// Self-contained Kotlin & Android JSON-RPC 2.0 Web Worker LSP Engine.
// Must NOT reference outer module imports/closures so it runs directly inside a Blob Worker.

export function kotlinLspWorkerMain() {
  'use strict';

  const docs = new Map(); // uri -> { uri, text, version }
  const workspaceDocs = new Map(); // uri -> text
  const analysisCache = new Map(); // uri -> { text, result }

  let settings = {
    diagnosticsEnable: true,
    unusedWarn: true,
    nullSafetyHints: true,
    androidSupport: true,
    inlayTypeHints: true,
    inlayParamHints: true,
    tabSize: 4,
  };

  function post(msg) {
    self.postMessage(msg);
  }
  function sendNotification(method, params) {
    post({ jsonrpc: '2.0', method, params });
  }
  function sendResult(id, result) {
    post({ jsonrpc: '2.0', id, result });
  }
  function sendError(id, code, message) {
    post({ jsonrpc: '2.0', id, error: { code, message } });
  }

  // ── Line / Position Utilities ────────────────────────────────────────────
  function buildLineOffsets(text) {
    const offsets = [0];
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) offsets.push(i + 1);
    }
    return offsets;
  }

  function offsetToPos(offsets, offset) {
    const clamped = Math.max(0, offset);
    let lo = 0;
    let hi = offsets.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (offsets[mid] <= clamped) lo = mid + 1;
      else hi = mid - 1;
    }
    const line = Math.max(0, hi);
    return { line, character: Math.max(0, clamped - offsets[line]) };
  }

  function posToOffset(offsets, textLength, pos) {
    const line = Math.max(0, Math.min((pos && pos.line) || 0, offsets.length - 1));
    const lineStart = offsets[line];
    const lineEnd = line + 1 < offsets.length ? offsets[line + 1] - 1 : textLength;
    return Math.min(lineStart + Math.max(0, (pos && pos.character) || 0), lineEnd);
  }

  function makeRange(offsets, start, end) {
    return {
      start: offsetToPos(offsets, start),
      end: offsetToPos(offsets, Math.max(start, end)),
    };
  }

  // ── Kotlin Keywords, Builtins, Stdlib, Coroutines, Android & Compose ─────
  const KOTLIN_KEYWORDS = [
    'abstract', 'actual', 'annotation', 'as', 'break', 'by', 'catch', 'class', 'companion',
    'const', 'constructor', 'continue', 'crossinline', 'data', 'delegate', 'do', 'else',
    'enum', 'expect', 'external', 'false', 'field', 'file', 'final', 'finally', 'for', 'fun',
    'get', 'if', 'import', 'in', 'infix', 'init', 'inline', 'inner', 'interface', 'internal',
    'is', 'lateinit', 'noinline', 'null', 'object', 'open', 'operator', 'out', 'override',
    'package', 'param', 'private', 'property', 'protected', 'public', 'reified', 'return',
    'sealed', 'set', 'super', 'suspend', 'tailrec', 'this', 'throw', 'true', 'try', 'typealias',
    'typeof', 'val', 'value', 'var', 'vararg', 'when', 'where', 'while',
  ];

  const KEYWORD_DOCS = {
    val: 'Read-only local variable or property (`val name: Type = value`). Equivalent to `final` in Java.',
    var: 'Mutable local variable or property (`var name: Type = value`). Prefer `val` when not reassigned.',
    fun: 'Declares a function, method, or extension function (`fun Receiver.name(args): ReturnType`).',
    suspend: 'Marks a function as suspending so it can pause/resume inside a Kotlin Coroutine without blocking a thread.',
    data: 'Modifier for classes that automatically generates `equals()`, `hashCode()`, `toString()`, `copy()`, and `componentN()`.',
    sealed: 'Restricts class or interface inheritance to the same package/module, enabling exhaustive `when` checks.',
    object: 'Declares a thread-safe singleton instance or anonymous object expression.',
    companion: 'Declares a singleton companion object tied to its enclosing class (replaces Java `static` members).',
    lateinit: 'Allows non-null `var` properties to be initialized after construction (checked at runtime).',
    inline: 'Inlines the function body and lambda arguments at call sites to eliminate allocation overhead.',
    reified: 'Preserves generic type parameter `T` at runtime inside an `inline fun`.',
    when: 'Pattern-matching expression/statement that replaces `switch` with smart casts and range/type checks.',
    by: 'Delegates property getter/setter (`by lazy`, `by remember`) or interface implementation to another object.',
    init: 'Initializer block executed when an instance of a class is constructed.',
    override: 'Explicitly overrides a member from a superclass or interface.',
    typealias: 'Defines an alternative name for an existing type without creating a new runtime class.',
  };

  const KOTLIN_PRIMITIVES = [
    'Any', 'Unit', 'Nothing', 'Boolean', 'Byte', 'Short', 'Int', 'Long', 'Float', 'Double',
    'UByte', 'UShort', 'UInt', 'ULong', 'Char', 'String', 'CharSequence', 'Number', 'Array',
    'IntArray', 'LongArray', 'FloatArray', 'DoubleArray', 'BooleanArray', 'ByteArray',
  ];

  const SCOPE_MEMBERS = [
    { label: 'let', kind: 2, detail: 'inline fun <T, R> T.let(block: (T) -> R): R', insertText: 'let { ${1:it} -> $0 }', params: ['block: (T) -> R'], doc: 'Calls `block` with `this` as argument (`it`) and returns its result. Ideal for null-safe chaining `x?.let { ... }`.' },
    { label: 'apply', kind: 2, detail: 'inline fun <T> T.apply(block: T.() -> Unit): T', insertText: 'apply {\n    $0\n}', params: ['block: T.() -> Unit'], doc: 'Configures the receiver object (`this`) and returns the receiver itself.' },
    { label: 'also', kind: 2, detail: 'inline fun <T> T.also(block: (T) -> Unit): T', insertText: 'also { ${1:it} -> $0 }', params: ['block: (T) -> Unit'], doc: 'Performs a side-effect with `it` and returns the original receiver.' },
    { label: 'run', kind: 2, detail: 'inline fun <T, R> T.run(block: T.() -> R): R', insertText: 'run {\n    $0\n}', params: ['block: T.() -> R'], doc: 'Executes `block` with `this` receiver and returns the lambda result.' },
    { label: 'takeIf', kind: 2, detail: 'inline fun <T> T.takeIf(predicate: (T) -> Boolean): T?', insertText: 'takeIf { ${1:condition} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns `this` if it satisfies `predicate`, or `null` otherwise.' },
    { label: 'takeUnless', kind: 2, detail: 'inline fun <T> T.takeUnless(predicate: (T) -> Boolean): T?', insertText: 'takeUnless { ${1:condition} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns `this` if it does NOT satisfy `predicate`, or `null` otherwise.' },
    { label: 'toString', kind: 2, detail: 'open fun toString(): String', insertText: 'toString()', doc: 'Returns a string representation of the object.' },
    { label: 'equals', kind: 2, detail: 'open operator fun equals(other: Any?): Boolean', insertText: 'equals(${1:other})', params: ['other: Any?'], doc: 'Checks structural equality with `other`.' },
    { label: 'hashCode', kind: 2, detail: 'open fun hashCode(): Int', insertText: 'hashCode()', doc: 'Returns a hash code value for the object.' },
  ];

  const STD_TYPES = {
    String: {
      doc: 'Immutable sequence of UTF-16 characters (`kotlin.String`). Supports string templates `"$name"` and raw strings `"""..."""`.',
      members: [
        { label: 'length', kind: 10, detail: 'val length: Int', insertText: 'length', doc: 'Length of this character sequence.' },
        { label: 'isEmpty', kind: 2, detail: 'fun isEmpty(): Boolean', insertText: 'isEmpty()', doc: 'Returns `true` if the string has length 0.' },
        { label: 'isNotEmpty', kind: 2, detail: 'fun isNotEmpty(): Boolean', insertText: 'isNotEmpty()', doc: 'Returns `true` if the string is not empty.' },
        { label: 'isBlank', kind: 2, detail: 'fun isBlank(): Boolean', insertText: 'isBlank()', doc: 'Returns `true` if empty or contains only whitespace.' },
        { label: 'isNotBlank', kind: 2, detail: 'fun isNotBlank(): Boolean', insertText: 'isNotBlank()', doc: 'Returns `true` if contains non-whitespace characters.' },
        { label: 'trim', kind: 2, detail: 'fun trim(): String', insertText: 'trim()', doc: 'Removes leading and trailing whitespace.' },
        { label: 'trimIndent', kind: 2, detail: 'fun trimIndent(): String', insertText: 'trimIndent()', doc: 'Removes common minimal indent of all input lines.' },
        { label: 'lowercase', kind: 2, detail: 'fun lowercase(): String', insertText: 'lowercase()', doc: 'Returns a copy converted to lower case.' },
        { label: 'uppercase', kind: 2, detail: 'fun uppercase(): String', insertText: 'uppercase()', doc: 'Returns a copy converted to upper case.' },
        { label: 'split', kind: 2, detail: 'fun split(vararg delimiters: String): List<String>', insertText: 'split("${1:,}")', params: ['delimiters: String'], doc: 'Splits this string around occurrences of the specified delimiters.' },
        { label: 'contains', kind: 2, detail: 'operator fun contains(other: CharSequence, ignoreCase: Boolean = false): Boolean', insertText: 'contains(${1:other})', params: ['other: CharSequence', 'ignoreCase: Boolean'], doc: 'Returns `true` if this string contains `other`.' },
        { label: 'startsWith', kind: 2, detail: 'fun startsWith(prefix: String, ignoreCase: Boolean = false): Boolean', insertText: 'startsWith("${1:prefix}")', params: ['prefix: String', 'ignoreCase: Boolean'], doc: 'Returns `true` if this string starts with `prefix`.' },
        { label: 'endsWith', kind: 2, detail: 'fun endsWith(suffix: String, ignoreCase: Boolean = false): Boolean', insertText: 'endsWith("${1:suffix}")', params: ['suffix: String', 'ignoreCase: Boolean'], doc: 'Returns `true` if this string ends with `suffix`.' },
        { label: 'replace', kind: 2, detail: 'fun replace(oldValue: String, newValue: String): String', insertText: 'replace("${1:old}", "${2:new}")', params: ['oldValue: String', 'newValue: String'], doc: 'Replaces all occurrences of `oldValue` with `newValue`.' },
        { label: 'substring', kind: 2, detail: 'fun substring(startIndex: Int, endIndex: Int): String', insertText: 'substring(${1:0}, ${2:length})', params: ['startIndex: Int', 'endIndex: Int'], doc: 'Returns a substring from `startIndex` to `endIndex`.' },
        { label: 'substringBefore', kind: 2, detail: 'fun substringBefore(delimiter: String): String', insertText: 'substringBefore("${1:.}")', params: ['delimiter: String'], doc: 'Returns the part before the first occurrence of `delimiter`.' },
        { label: 'substringAfter', kind: 2, detail: 'fun substringAfter(delimiter: String): String', insertText: 'substringAfter("${1:.}")', params: ['delimiter: String'], doc: 'Returns the part after the first occurrence of `delimiter`.' },
        { label: 'toInt', kind: 2, detail: 'fun toInt(): Int', insertText: 'toInt()', doc: 'Parses the string as an `Int`.' },
        { label: 'toIntOrNull', kind: 2, detail: 'fun toIntOrNull(): Int?', insertText: 'toIntOrNull()', doc: 'Parses the string as an `Int` or returns `null`.' },
        { label: 'toLongOrNull', kind: 2, detail: 'fun toLongOrNull(): Long?', insertText: 'toLongOrNull()', doc: 'Parses the string as a `Long` or returns `null`.' },
        { label: 'toDoubleOrNull', kind: 2, detail: 'fun toDoubleOrNull(): Double?', insertText: 'toDoubleOrNull()', doc: 'Parses the string as a `Double` or returns `null`.' },
        { label: 'format', kind: 2, detail: 'fun format(vararg args: Any?): String', insertText: 'format(${1:args})', params: ['vararg args: Any?'], doc: 'Formats this string using Java printf-style specifiers.' },
      ],
    },
    List: {
      doc: 'Generic read-only ordered collection of elements (`kotlin.collections.List<E>`).',
      members: [
        { label: 'size', kind: 10, detail: 'val size: Int', insertText: 'size', doc: 'Returns the number of elements in the list.' },
        { label: 'isEmpty', kind: 2, detail: 'fun isEmpty(): Boolean', insertText: 'isEmpty()', doc: 'Returns `true` if the list contains no elements.' },
        { label: 'isNotEmpty', kind: 2, detail: 'fun isNotEmpty(): Boolean', insertText: 'isNotEmpty()', doc: 'Returns `true` if the list is not empty.' },
        { label: 'first', kind: 2, detail: 'fun first(): T', insertText: 'first()', doc: 'Returns the first element.' },
        { label: 'firstOrNull', kind: 2, detail: 'fun firstOrNull(): T?', insertText: 'firstOrNull()', doc: 'Returns the first element, or `null` if empty.' },
        { label: 'last', kind: 2, detail: 'fun last(): T', insertText: 'last()', doc: 'Returns the last element.' },
        { label: 'lastOrNull', kind: 2, detail: 'fun lastOrNull(): T?', insertText: 'lastOrNull()', doc: 'Returns the last element, or `null` if empty.' },
        { label: 'map', kind: 2, detail: 'inline fun <T, R> Iterable<T>.map(transform: (T) -> R): List<R>', insertText: 'map { ${1:it} }', params: ['transform: (T) -> R'], doc: 'Returns a list containing the results of applying `transform` to each element.' },
        { label: 'mapNotNull', kind: 2, detail: 'inline fun <T, R : Any> Iterable<T>.mapNotNull(transform: (T) -> R?): List<R>', insertText: 'mapNotNull { ${1:it} }', params: ['transform: (T) -> R?'], doc: 'Maps elements and filters out `null` results.' },
        { label: 'filter', kind: 2, detail: 'inline fun <T> Iterable<T>.filter(predicate: (T) -> Boolean): List<T>', insertText: 'filter { ${1:it != null} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns a list containing only elements matching `predicate`.' },
        { label: 'forEach', kind: 2, detail: 'inline fun <T> Iterable<T>.forEach(action: (T) -> Unit)', insertText: 'forEach { ${1:item} ->\n    $0\n}', params: ['action: (T) -> Unit'], doc: 'Performs `action` on each element.' },
        { label: 'forEachIndexed', kind: 2, detail: 'inline fun <T> Iterable<T>.forEachIndexed(action: (index: Int, T) -> Unit)', insertText: 'forEachIndexed { ${1:index}, ${2:item} ->\n    $0\n}', params: ['action: (Int, T) -> Unit'], doc: 'Performs `action` on each element with its index.' },
        { label: 'find', kind: 2, detail: 'inline fun <T> Iterable<T>.find(predicate: (T) -> Boolean): T?', insertText: 'find { ${1:condition} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns the first element matching `predicate`, or `null`.' },
        { label: 'any', kind: 2, detail: 'inline fun <T> Iterable<T>.any(predicate: (T) -> Boolean): Boolean', insertText: 'any { ${1:condition} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns `true` if at least one element matches `predicate`.' },
        { label: 'all', kind: 2, detail: 'inline fun <T> Iterable<T>.all(predicate: (T) -> Boolean): Boolean', insertText: 'all { ${1:condition} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns `true` if all elements match `predicate`.' },
        { label: 'none', kind: 2, detail: 'inline fun <T> Iterable<T>.none(predicate: (T) -> Boolean): Boolean', insertText: 'none { ${1:condition} }', params: ['predicate: (T) -> Boolean'], doc: 'Returns `true` if no elements match `predicate`.' },
        { label: 'flatMap', kind: 2, detail: 'inline fun <T, R> Iterable<T>.flatMap(transform: (T) -> Iterable<R>): List<R>', insertText: 'flatMap { ${1:it} }', params: ['transform: (T) -> Iterable<R>'], doc: 'Flattens mapped iterables into a single list.' },
        { label: 'fold', kind: 2, detail: 'inline fun <T, R> Iterable<T>.fold(initial: R, operation: (acc: R, T) -> R): R', insertText: 'fold(${1:initial}) { ${2:acc}, ${3:item} -> $0 }', params: ['initial: R', 'operation: (R, T) -> R'], doc: 'Accumulates a value starting with `initial`.' },
        { label: 'groupBy', kind: 2, detail: 'inline fun <T, K> Iterable<T>.groupBy(keySelector: (T) -> K): Map<K, List<T>>', insertText: 'groupBy { ${1:it} }', params: ['keySelector: (T) -> K'], doc: 'Groups elements by the key returned by `keySelector`.' },
        { label: 'associateBy', kind: 2, detail: 'inline fun <T, K> Iterable<T>.associateBy(keySelector: (T) -> K): Map<K, T>', insertText: 'associateBy { ${1:it} }', params: ['keySelector: (T) -> K'], doc: 'Creates a `Map` indexed by `keySelector`.' },
        { label: 'sortedBy', kind: 2, detail: 'inline fun <T, R : Comparable<R>> Iterable<T>.sortedBy(selector: (T) -> R?): List<T>', insertText: 'sortedBy { ${1:it} }', params: ['selector: (T) -> R?'], doc: 'Returns a list sorted by `selector`.' },
        { label: 'distinct', kind: 2, detail: 'fun <T> Iterable<T>.distinct(): List<T>', insertText: 'distinct()', doc: 'Returns a list containing only distinct elements.' },
        { label: 'joinToString', kind: 2, detail: 'fun <T> Iterable<T>.joinToString(separator: CharSequence = ", "): String', insertText: 'joinToString("${1:, }")', params: ['separator: CharSequence'], doc: 'Creates a string from all elements separated by `separator`.' },
        { label: 'toMutableList', kind: 2, detail: 'fun <T> Collection<T>.toMutableList(): MutableList<T>', insertText: 'toMutableList()', doc: 'Returns a new mutable list copy.' },
        { label: 'toSet', kind: 2, detail: 'fun <T> Iterable<T>.toSet(): Set<T>', insertText: 'toSet()', doc: 'Returns a `Set` of all elements.' },
      ],
    },
    MutableList: {
      doc: 'Generic mutable ordered collection (`kotlin.collections.MutableList<E>`).',
      extends: 'List',
      members: [
        { label: 'add', kind: 2, detail: 'fun add(element: E): Boolean', insertText: 'add(${1:element})', params: ['element: E'], doc: 'Appends `element` to the end of the list.' },
        { label: 'addAll', kind: 2, detail: 'fun addAll(elements: Collection<E>): Boolean', insertText: 'addAll(${1:elements})', params: ['elements: Collection<E>'], doc: 'Appends all elements from `elements`.' },
        { label: 'remove', kind: 2, detail: 'fun remove(element: E): Boolean', insertText: 'remove(${1:element})', params: ['element: E'], doc: 'Removes the first occurrence of `element`.' },
        { label: 'removeAt', kind: 2, detail: 'fun removeAt(index: Int): E', insertText: 'removeAt(${1:index})', params: ['index: Int'], doc: 'Removes and returns the element at `index`.' },
        { label: 'clear', kind: 2, detail: 'fun clear()', insertText: 'clear()', doc: 'Removes all elements from the list.' },
        { label: 'sort', kind: 2, detail: 'fun sort()', insertText: 'sort()', doc: 'Sorts the list in-place.' },
      ],
    },
    Map: {
      doc: 'Read-only key-value dictionary (`kotlin.collections.Map<K, V>`).',
      members: [
        { label: 'size', kind: 10, detail: 'val size: Int', insertText: 'size', doc: 'Number of key-value pairs in the map.' },
        { label: 'keys', kind: 10, detail: 'val keys: Set<K>', insertText: 'keys', doc: 'Read-only `Set` of all keys.' },
        { label: 'values', kind: 10, detail: 'val values: Collection<V>', insertText: 'values', doc: 'Read-only `Collection` of all values.' },
        { label: 'entries', kind: 10, detail: 'val entries: Set<Map.Entry<K, V>>', insertText: 'entries', doc: 'Read-only `Set` of all key/value entries.' },
        { label: 'getOrDefault', kind: 2, detail: 'fun getOrDefault(key: K, defaultValue: V): V', insertText: 'getOrDefault(${1:key}, ${2:defaultValue})', params: ['key: K', 'defaultValue: V'], doc: 'Returns the value for `key`, or `defaultValue`.' },
        { label: 'containsKey', kind: 2, detail: 'fun containsKey(key: K): Boolean', insertText: 'containsKey(${1:key})', params: ['key: K'], doc: 'Returns `true` if `key` is present.' },
        { label: 'forEach', kind: 2, detail: 'inline fun forEach(action: (Map.Entry<K, V>) -> Unit)', insertText: 'forEach { (${1:k}, ${2:v}) ->\n    $0\n}', params: ['action: (Map.Entry<K, V>) -> Unit'], doc: 'Iterates over all key-value pairs.' },
      ],
    },
    MutableMap: {
      doc: 'Mutable key-value dictionary (`kotlin.collections.MutableMap<K, V>`).',
      extends: 'Map',
      members: [
        { label: 'put', kind: 2, detail: 'fun put(key: K, value: V): V?', insertText: 'put(${1:key}, ${2:value})', params: ['key: K', 'value: V'], doc: 'Associates `value` with `key`.' },
        { label: 'remove', kind: 2, detail: 'fun remove(key: K): V?', insertText: 'remove(${1:key})', params: ['key: K'], doc: 'Removes `key` and its value.' },
        { label: 'getOrPut', kind: 2, detail: 'inline fun getOrPut(key: K, defaultValue: () -> V): V', insertText: 'getOrPut(${1:key}) { ${2:defaultValue} }', params: ['key: K', 'defaultValue: () -> V'], doc: 'Returns the value for `key` or computes & puts `defaultValue`.' },
        { label: 'clear', kind: 2, detail: 'fun clear()', insertText: 'clear()', doc: 'Removes all entries.' },
      ],
    },
    Flow: {
      doc: 'Asynchronous cold data stream (`kotlinx.coroutines.flow.Flow<T>`).',
      members: [
        { label: 'collect', kind: 2, detail: 'suspend fun collect(collector: FlowCollector<T>)', insertText: 'collect { ${1:value} ->\n    $0\n}', params: ['collector: (T) -> Unit'], doc: 'Terminal operator that collects emitted values.' },
        { label: 'collectLatest', kind: 2, detail: 'suspend fun collectLatest(action: suspend (value: T) -> Unit)', insertText: 'collectLatest { ${1:value} ->\n    $0\n}', params: ['action: suspend (T) -> Unit'], doc: 'Collects values, cancelling the previous block on new emissions.' },
        { label: 'map', kind: 2, detail: 'fun <T, R> Flow<T>.map(transform: suspend (T) -> R): Flow<R>', insertText: 'map { ${1:it} }', params: ['transform: suspend (T) -> R'], doc: 'Transforms each emitted value.' },
        { label: 'filter', kind: 2, detail: 'fun <T> Flow<T>.filter(predicate: suspend (T) -> Boolean): Flow<T>', insertText: 'filter { ${1:condition} }', params: ['predicate: suspend (T) -> Boolean'], doc: 'Emits only values matching `predicate`.' },
        { label: 'catch', kind: 2, detail: 'fun <T> Flow<T>.catch(action: suspend FlowCollector<T>.(Throwable) -> Unit): Flow<T>', insertText: 'catch { ${1:e} ->\n    $0\n}', params: ['action: suspend (Throwable) -> Unit'], doc: 'Catches upstream exceptions.' },
        { label: 'flowOn', kind: 2, detail: 'fun <T> Flow<T>.flowOn(context: CoroutineContext): Flow<T>', insertText: 'flowOn(Dispatchers.${1:IO})', params: ['context: CoroutineContext'], doc: 'Changes the coroutine dispatcher for upstream operations.' },
        { label: 'stateIn', kind: 2, detail: 'fun <T> Flow<T>.stateIn(scope: CoroutineScope, started: SharingStarted, initialValue: T): StateFlow<T>', insertText: 'stateIn(${1:viewModelScope}, SharingStarted.WhileSubscribed(5000), ${2:initial})', params: ['scope', 'started', 'initialValue'], doc: 'Converts a cold `Flow` into a hot `StateFlow`.' },
      ],
    },
    StateFlow: {
      doc: 'Hot state-holder observable flow (`kotlinx.coroutines.flow.StateFlow<T>`).',
      extends: 'Flow',
      members: [
        { label: 'value', kind: 10, detail: 'val value: T', insertText: 'value', doc: 'Current value of this `StateFlow`.' },
        { label: 'collectAsState', kind: 2, detail: '@Composable fun <T> StateFlow<T>.collectAsState(): State<T>', insertText: 'collectAsState()', doc: 'Collects values from this `StateFlow` as Compose `State<T>`.' },
      ],
    },
    MutableStateFlow: {
      doc: 'Mutable `StateFlow` that allows updating its value atomically (`kotlinx.coroutines.flow.MutableStateFlow<T>`).',
      extends: 'StateFlow',
      members: [
        { label: 'value', kind: 10, detail: 'var value: T', insertText: 'value', doc: 'Gets or sets the current value.' },
        { label: 'update', kind: 2, detail: 'inline fun <T> MutableStateFlow<T>.update(function: (T) -> T)', insertText: 'update { ${1:current} -> $0 }', params: ['function: (T) -> T'], doc: 'Atomically updates the value using compare-and-set.' },
        { label: 'asStateFlow', kind: 2, detail: 'fun <T> MutableStateFlow<T>.asStateFlow(): StateFlow<T>', insertText: 'asStateFlow()', doc: 'Exposes a read-only `StateFlow` view.' },
      ],
    },
    CoroutineScope: {
      doc: 'Defines a lifecycle scope for structured concurrency (`kotlinx.coroutines.CoroutineScope`).',
      members: [
        { label: 'launch', kind: 2, detail: 'fun CoroutineScope.launch(context: CoroutineContext = EmptyCoroutineContext, block: suspend CoroutineScope.() -> Unit): Job', insertText: 'launch {\n    $0\n}', params: ['context', 'block'], doc: 'Launches a new coroutine without blocking the current thread.' },
        { label: 'async', kind: 2, detail: 'fun <T> CoroutineScope.async(context: CoroutineContext = EmptyCoroutineContext, block: suspend CoroutineScope.() -> T): Deferred<T>', insertText: 'async {\n    $0\n}', params: ['context', 'block'], doc: 'Starts a coroutine and returns its future result as `Deferred<T>`.' },
        { label: 'cancel', kind: 2, detail: 'fun CoroutineScope.cancel(cause: CancellationException? = null)', insertText: 'cancel()', doc: 'Cancels this scope and all its child coroutines.' },
      ],
    },
    Dispatchers: {
      doc: 'Standard coroutine dispatchers (`kotlinx.coroutines.Dispatchers`).',
      members: [
        { label: 'Main', kind: 10, detail: 'val Main: MainCoroutineDispatcher', insertText: 'Main', doc: 'UI / main thread dispatcher (Android Looper.getMainLooper()).' },
        { label: 'IO', kind: 10, detail: 'val IO: CoroutineDispatcher', insertText: 'IO', doc: 'Optimized for offloading blocking disk and network IO.' },
        { label: 'Default', kind: 10, detail: 'val Default: CoroutineDispatcher', insertText: 'Default', doc: 'Shared thread pool for CPU-intensive work.' },
        { label: 'Unconfined', kind: 10, detail: 'val Unconfined: CoroutineDispatcher', insertText: 'Unconfined', doc: 'Not confined to any specific thread.' },
      ],
    },
    Log: {
      doc: 'Android logging API (`android.util.Log`).',
      members: [
        { label: 'd', kind: 2, detail: 'fun d(tag: String?, msg: String): Int', insertText: 'd(${1:TAG}, "${2:message}")', params: ['tag: String?', 'msg: String'], doc: 'Send a DEBUG log message.' },
        { label: 'i', kind: 2, detail: 'fun i(tag: String?, msg: String): Int', insertText: 'i(${1:TAG}, "${2:message}")', params: ['tag: String?', 'msg: String'], doc: 'Send an INFO log message.' },
        { label: 'w', kind: 2, detail: 'fun w(tag: String?, msg: String): Int', insertText: 'w(${1:TAG}, "${2:message}")', params: ['tag: String?', 'msg: String'], doc: 'Send a WARN log message.' },
        { label: 'e', kind: 2, detail: 'fun e(tag: String?, msg: String, tr: Throwable? = null): Int', insertText: 'e(${1:TAG}, "${2:message}", ${3:e})', params: ['tag: String?', 'msg: String', 'tr: Throwable?'], doc: 'Send an ERROR log message.' },
        { label: 'v', kind: 2, detail: 'fun v(tag: String?, msg: String): Int', insertText: 'v(${1:TAG}, "${2:message}")', params: ['tag: String?', 'msg: String'], doc: 'Send a VERBOSE log message.' },
      ],
    },
    Modifier: {
      doc: 'Jetpack Compose UI layout & behavior modifier (`androidx.compose.ui.Modifier`).',
      members: [
        { label: 'fillMaxSize', kind: 2, detail: 'fun Modifier.fillMaxSize(fraction: Float = 1f): Modifier', insertText: 'fillMaxSize()', params: ['fraction: Float'], doc: 'Fills the maximum incoming width and height.' },
        { label: 'fillMaxWidth', kind: 2, detail: 'fun Modifier.fillMaxWidth(fraction: Float = 1f): Modifier', insertText: 'fillMaxWidth()', params: ['fraction: Float'], doc: 'Fills the maximum incoming width.' },
        { label: 'fillMaxHeight', kind: 2, detail: 'fun Modifier.fillMaxHeight(fraction: Float = 1f): Modifier', insertText: 'fillMaxHeight()', params: ['fraction: Float'], doc: 'Fills the maximum incoming height.' },
        { label: 'padding', kind: 2, detail: 'fun Modifier.padding(all: Dp): Modifier', insertText: 'padding(${1:16}.dp)', params: ['all: Dp'], doc: 'Applies spacing around the composable content.' },
        { label: 'size', kind: 2, detail: 'fun Modifier.size(size: Dp): Modifier', insertText: 'size(${1:48}.dp)', params: ['size: Dp'], doc: 'Sets preferred width and height.' },
        { label: 'height', kind: 2, detail: 'fun Modifier.height(height: Dp): Modifier', insertText: 'height(${1:16}.dp)', params: ['height: Dp'], doc: 'Sets preferred height.' },
        { label: 'width', kind: 2, detail: 'fun Modifier.width(width: Dp): Modifier', insertText: 'width(${1:120}.dp)', params: ['width: Dp'], doc: 'Sets preferred width.' },
        { label: 'background', kind: 2, detail: 'fun Modifier.background(color: Color, shape: Shape = RectangleShape): Modifier', insertText: 'background(${1:MaterialTheme.colorScheme.surface})', params: ['color: Color', 'shape: Shape'], doc: 'Draws a background color behind the content.' },
        { label: 'clip', kind: 2, detail: 'fun Modifier.clip(shape: Shape): Modifier', insertText: 'clip(RoundedCornerShape(${1:12}.dp))', params: ['shape: Shape'], doc: 'Clips the content to `shape`.' },
        { label: 'clickable', kind: 2, detail: 'fun Modifier.clickable(enabled: Boolean = true, onClick: () -> Unit): Modifier', insertText: 'clickable { $0 }', params: ['enabled: Boolean', 'onClick: () -> Unit'], doc: 'Makes the composable respond to click/tap input.' },
        { label: 'weight', kind: 2, detail: 'fun Modifier.weight(weight: Float, fill: Boolean = true): Modifier', insertText: 'weight(${1:1f})', params: ['weight: Float', 'fill: Boolean'], doc: 'Sizes element proportionally inside a `Row` or `Column`.' },
      ],
    },
    Context: {
      doc: 'Android application environment interface (`android.content.Context`).',
      members: [
        { label: 'getString', kind: 2, detail: 'fun getString(resId: Int): String', insertText: 'getString(R.string.${1:app_name})', params: ['resId: Int'], doc: 'Returns a localized string from application resources.' },
        { label: 'startActivity', kind: 2, detail: 'fun startActivity(intent: Intent)', insertText: 'startActivity(${1:intent})', params: ['intent: Intent'], doc: 'Launches a new Android `Activity`.' },
        { label: 'getSharedPreferences', kind: 2, detail: 'fun getSharedPreferences(name: String, mode: Int): SharedPreferences', insertText: 'getSharedPreferences("${1:prefs}", Context.MODE_PRIVATE)', params: ['name: String', 'mode: Int'], doc: 'Retrieves a `SharedPreferences` instance.' },
        { label: 'filesDir', kind: 10, detail: 'val filesDir: File', insertText: 'filesDir', doc: 'Internal app-private files directory.' },
        { label: 'cacheDir', kind: 10, detail: 'val cacheDir: File', insertText: 'cacheDir', doc: 'Internal app-private cache directory.' },
        { label: 'packageName', kind: 10, detail: 'val packageName: String', insertText: 'packageName', doc: 'The application package name.' },
      ],
    },
    Toast: {
      doc: 'Android short popup notification (`android.widget.Toast`).',
      members: [
        { label: 'makeText', kind: 2, detail: 'fun makeText(context: Context, text: CharSequence, duration: Int): Toast', insertText: 'makeText(${1:context}, "${2:Message}", Toast.LENGTH_SHORT).show()', params: ['context: Context', 'text: CharSequence', 'duration: Int'], doc: 'Creates a standard toast view containing text.' },
        { label: 'LENGTH_SHORT', kind: 21, detail: 'const val LENGTH_SHORT: Int = 0', insertText: 'LENGTH_SHORT', doc: 'Show the toast for a short period of time.' },
        { label: 'LENGTH_LONG', kind: 21, detail: 'const val LENGTH_LONG: Int = 1', insertText: 'LENGTH_LONG', doc: 'Show the toast for a long period of time.' },
      ],
    },
  };

  const STD_FUNCTIONS = [
    { label: 'println', kind: 3, detail: 'fun println(message: Any?)', insertText: 'println($1)', params: ['message: Any?'], doc: 'Prints `message` and a line separator to standard output.' },
    { label: 'print', kind: 3, detail: 'fun print(message: Any?)', insertText: 'print($1)', params: ['message: Any?'], doc: 'Prints `message` to standard output.' },
    { label: 'listOf', kind: 3, detail: 'fun <T> listOf(vararg elements: T): List<T>', insertText: 'listOf($1)', params: ['vararg elements: T'], doc: 'Returns a new read-only `List` of the given elements.' },
    { label: 'mutableListOf', kind: 3, detail: 'fun <T> mutableListOf(vararg elements: T): MutableList<T>', insertText: 'mutableListOf($1)', params: ['vararg elements: T'], doc: 'Returns a new `MutableList` with the given elements.' },
    { label: 'mapOf', kind: 3, detail: 'fun <K, V> mapOf(vararg pairs: Pair<K, V>): Map<K, V>', insertText: 'mapOf(${1:"key"} to ${2:value})', params: ['vararg pairs: Pair<K, V>'], doc: 'Returns a new read-only `Map` with the given pairs.' },
    { label: 'mutableMapOf', kind: 3, detail: 'fun <K, V> mutableMapOf(vararg pairs: Pair<K, V>): MutableMap<K, V>', insertText: 'mutableMapOf(${1:"key"} to ${2:value})', params: ['vararg pairs: Pair<K, V>'], doc: 'Returns a new `MutableMap`.' },
    { label: 'setOf', kind: 3, detail: 'fun <T> setOf(vararg elements: T): Set<T>', insertText: 'setOf($1)', params: ['vararg elements: T'], doc: 'Returns a new read-only `Set`.' },
    { label: 'mutableSetOf', kind: 3, detail: 'fun <T> mutableSetOf(vararg elements: T): MutableSet<T>', insertText: 'mutableSetOf($1)', params: ['vararg elements: T'], doc: 'Returns a new `MutableSet`.' },
    { label: 'emptyList', kind: 3, detail: 'fun <T> emptyList(): List<T>', insertText: 'emptyList()', doc: 'Returns an empty read-only `List`.' },
    { label: 'emptyMap', kind: 3, detail: 'fun <K, V> emptyMap(): Map<K, V>', insertText: 'emptyMap()', doc: 'Returns an empty read-only `Map`.' },
    { label: 'arrayOf', kind: 3, detail: 'fun <T> arrayOf(vararg elements: T): Array<T>', insertText: 'arrayOf($1)', params: ['vararg elements: T'], doc: 'Returns an array containing the specified elements.' },
    { label: 'buildList', kind: 3, detail: 'inline fun <E> buildList(builderAction: MutableList<E>.() -> Unit): List<E>', insertText: 'buildList {\n    $0\n}', params: ['builderAction'], doc: 'Builds a read-only `List` using a mutable builder.' },
    { label: 'buildString', kind: 3, detail: 'inline fun buildString(builderAction: StringBuilder.() -> Unit): String', insertText: 'buildString {\n    $0\n}', params: ['builderAction'], doc: 'Builds a `String` using a `StringBuilder` lambda.' },
    { label: 'require', kind: 3, detail: 'inline fun require(value: Boolean, lazyMessage: () -> Any)', insertText: 'require(${1:condition}) { "${2:Invalid argument}" }', params: ['value: Boolean', 'lazyMessage: () -> Any'], doc: 'Throws `IllegalArgumentException` if `value` is false.' },
    { label: 'check', kind: 3, detail: 'inline fun check(value: Boolean, lazyMessage: () -> Any)', insertText: 'check(${1:condition}) { "${2:Invalid state}" }', params: ['value: Boolean', 'lazyMessage: () -> Any'], doc: 'Throws `IllegalStateException` if `value` is false.' },
    { label: 'error', kind: 3, detail: 'inline fun error(message: Any): Nothing', insertText: 'error("${1:Unexpected state}")', params: ['message: Any'], doc: 'Throws `IllegalStateException` with `message`.' },
    { label: 'TODO', kind: 3, detail: 'inline fun TODO(reason: String = ""): Nothing', insertText: 'TODO("${1:Not yet implemented}")', params: ['reason: String'], doc: 'Always throws `NotImplementedError`.' },
    { label: 'repeat', kind: 3, detail: 'inline fun repeat(times: Int, action: (Int) -> Unit)', insertText: 'repeat(${1:times}) { ${2:index} ->\n    $0\n}', params: ['times: Int', 'action: (Int) -> Unit'], doc: 'Executes `action` the given number of times.' },
    { label: 'runCatching', kind: 3, detail: 'inline fun <R> runCatching(block: () -> R): Result<R>', insertText: 'runCatching {\n    $0\n}', params: ['block: () -> R'], doc: 'Calls `block` and encapsulates its return value or exception in `Result<R>`.' },
    { label: 'with', kind: 3, detail: 'inline fun <T, R> with(receiver: T, block: T.() -> R): R', insertText: 'with(${1:receiver}) {\n    $0\n}', params: ['receiver: T', 'block: T.() -> R'], doc: 'Calls `block` with `receiver` as `this`.' },
    { label: 'lazy', kind: 3, detail: 'fun <T> lazy(initializer: () -> T): Lazy<T>', insertText: 'lazy {\n    $0\n}', params: ['initializer: () -> T'], doc: 'Creates a thread-safe lazy property delegate.' },
    { label: 'withContext', kind: 3, detail: 'suspend fun <T> withContext(context: CoroutineContext, block: suspend CoroutineScope.() -> T): T', insertText: 'withContext(Dispatchers.${1:IO}) {\n    $0\n}', params: ['context: CoroutineContext', 'block'], doc: 'Suspends and runs `block` on the specified coroutine `context`.' },
    { label: 'delay', kind: 3, detail: 'suspend fun delay(timeMillis: Long)', insertText: 'delay(${1:1000L})', params: ['timeMillis: Long'], doc: 'Delays a coroutine without blocking a thread.' },
    { label: 'flow', kind: 3, detail: 'fun <T> flow(block: suspend FlowCollector<T>.() -> Unit): Flow<T>', insertText: 'flow {\n    emit($0)\n}', params: ['block'], doc: 'Creates a cold `Flow` from the given suspendable `block`.' },
  ];

  const ANDROID_COMPOSE_FUNCTIONS = [
    { label: 'Text', kind: 3, detail: '@Composable fun Text(text: String, modifier: Modifier = Modifier, color: Color = Color.Unspecified)', insertText: 'Text(text = "${1:Hello}")', params: ['text: String', 'modifier: Modifier', 'color: Color'], autoImport: 'androidx.compose.material3.Text', doc: 'Jetpack Compose Material 3 text composable.' },
    { label: 'Button', kind: 3, detail: '@Composable fun Button(onClick: () -> Unit, modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit)', insertText: 'Button(onClick = { $1 }) {\n    Text("${2:Click}")\n}', params: ['onClick: () -> Unit', 'modifier: Modifier'], autoImport: 'androidx.compose.material3.Button', doc: 'Material 3 filled button composable.' },
    { label: 'Column', kind: 3, detail: '@Composable fun Column(modifier: Modifier = Modifier, verticalArrangement: Arrangement.Vertical = Arrangement.Top, content: @Composable ColumnScope.() -> Unit)', insertText: 'Column(modifier = ${1:Modifier.fillMaxSize()}) {\n    $0\n}', params: ['modifier: Modifier', 'verticalArrangement', 'horizontalAlignment'], autoImport: 'androidx.compose.foundation.layout.Column', doc: 'Places its children in a vertical sequence.' },
    { label: 'Row', kind: 3, detail: '@Composable fun Row(modifier: Modifier = Modifier, horizontalArrangement: Arrangement.Horizontal = Arrangement.Start, content: @Composable RowScope.() -> Unit)', insertText: 'Row(modifier = ${1:Modifier.fillMaxWidth()}) {\n    $0\n}', params: ['modifier: Modifier', 'horizontalArrangement', 'verticalAlignment'], autoImport: 'androidx.compose.foundation.layout.Row', doc: 'Places its children in a horizontal sequence.' },
    { label: 'Box', kind: 3, detail: '@Composable fun Box(modifier: Modifier = Modifier, contentAlignment: Alignment = Alignment.TopStart, content: @Composable BoxScope.() -> Unit)', insertText: 'Box(modifier = ${1:Modifier.fillMaxSize()}) {\n    $0\n}', params: ['modifier: Modifier', 'contentAlignment'], autoImport: 'androidx.compose.foundation.layout.Box', doc: 'Stacks children on top of each other.' },
    { label: 'Spacer', kind: 3, detail: '@Composable fun Spacer(modifier: Modifier)', insertText: 'Spacer(modifier = Modifier.height(${1:16}.dp))', params: ['modifier: Modifier'], autoImport: 'androidx.compose.foundation.layout.Spacer', doc: 'Empty space layout component.' },
    { label: 'LazyColumn', kind: 3, detail: '@Composable fun LazyColumn(modifier: Modifier = Modifier, content: LazyListScope.() -> Unit)', insertText: 'LazyColumn(modifier = ${1:Modifier.fillMaxSize()}) {\n    items(${2:list}) { item ->\n        $0\n    }\n}', params: ['modifier: Modifier', 'state: LazyListState'], autoImport: 'androidx.compose.foundation.lazy.LazyColumn', doc: 'Vertically scrolling list that only composes visible items.' },
    { label: 'Scaffold', kind: 3, detail: '@Composable fun Scaffold(modifier: Modifier = Modifier, topBar: @Composable () -> Unit = {}, content: @Composable (PaddingValues) -> Unit)', insertText: 'Scaffold(\n    topBar = { $1 }\n) { innerPadding ->\n    $0\n}', params: ['modifier', 'topBar', 'bottomBar', 'floatingActionButton'], autoImport: 'androidx.compose.material3.Scaffold', doc: 'Material 3 basic visual layout structure.' },
    { label: 'Surface', kind: 3, detail: '@Composable fun Surface(modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.surface, content: @Composable () -> Unit)', insertText: 'Surface(modifier = ${1:Modifier.fillMaxSize()}) {\n    $0\n}', params: ['modifier', 'shape', 'color'], autoImport: 'androidx.compose.material3.Surface', doc: 'Material 3 surface container.' },
    { label: 'remember', kind: 3, detail: '@Composable inline fun <T> remember(crossinline calculation: () -> T): T', insertText: 'remember { $0 }', params: ['calculation: () -> T'], autoImport: 'androidx.compose.runtime.remember', doc: 'Remembers a computed value across recompositions.' },
    { label: 'mutableStateOf', kind: 3, detail: 'fun <T> mutableStateOf(value: T): MutableState<T>', insertText: 'mutableStateOf($1)', params: ['value: T'], autoImport: 'androidx.compose.runtime.mutableStateOf', doc: 'Creates observable Compose state.' },
    { label: 'LaunchedEffect', kind: 3, detail: '@Composable fun LaunchedEffect(key1: Any?, block: suspend CoroutineScope.() -> Unit)', insertText: 'LaunchedEffect(${1:Unit}) {\n    $0\n}', params: ['key1: Any?', 'block'], autoImport: 'androidx.compose.runtime.LaunchedEffect', doc: 'Runs a suspend block tied to composition lifecycle.' },
    { label: 'rememberCoroutineScope', kind: 3, detail: '@Composable fun rememberCoroutineScope(): CoroutineScope', insertText: 'rememberCoroutineScope()', autoImport: 'androidx.compose.runtime.rememberCoroutineScope', doc: 'Returns a `CoroutineScope` bound to this point in the composition.' },
  ];

  const KOTLIN_ANNOTATIONS = [
    { label: 'Composable', detail: 'androidx.compose.runtime.Composable', autoImport: 'androidx.compose.runtime.Composable', doc: 'Marks a function as a Jetpack Compose UI composable.' },
    { label: 'Preview', detail: 'androidx.compose.ui.tooling.preview.Preview', autoImport: 'androidx.compose.ui.tooling.preview.Preview', doc: 'Previews a `@Composable` function in tooling.' },
    { label: 'JvmStatic', detail: 'kotlin.jvm.JvmStatic', doc: 'Generates an additional static method on JVM for companion/object members.' },
    { label: 'JvmOverloads', detail: 'kotlin.jvm.JvmOverloads', doc: 'Generates Java method overloads for default parameter values.' },
    { label: 'JvmField', detail: 'kotlin.jvm.JvmField', doc: 'Exposes a Kotlin property as a public JVM field without getters/setters.' },
    { label: 'JvmInline', detail: 'kotlin.jvm.JvmInline', doc: 'Marks a `value class` as inline on the JVM.' },
    { label: 'Deprecated', detail: 'kotlin.Deprecated', doc: 'Marks a declaration as deprecated with optional `ReplaceWith`.' },
    { label: 'Suppress', detail: 'kotlin.Suppress', doc: 'Suppresses specified compiler/lint warnings.' },
    { label: 'OptIn', detail: 'kotlin.OptIn', doc: 'Opts in to experimental APIs.' },
    { label: 'Throws', detail: 'kotlin.jvm.Throws', doc: 'Declares checked exceptions for Java interoperability.' },
    { label: 'Volatile', detail: 'kotlin.jvm.Volatile', doc: 'Marks the JVM backing field as `volatile`.' },
    { label: 'Synchronized', detail: 'kotlin.jvm.Synchronized', doc: 'Marks the JVM method as `synchronized`.' },
    { label: 'Parcelize', detail: 'kotlinx.parcelize.Parcelize', autoImport: 'kotlinx.parcelize.Parcelize', doc: 'Automatically generates Android `Parcelable` implementation.' },
    { label: 'Serializable', detail: 'kotlinx.serialization.Serializable', autoImport: 'kotlinx.serialization.Serializable', doc: 'Generates a `kotlinx.serialization` serializer for this class.' },
    { label: 'Test', detail: 'org.junit.Test', autoImport: 'org.junit.Test', doc: 'Marks a function as a JUnit test case.' },
  ];

  const KNOWN_AUTO_IMPORTS = {
    Bundle: 'android.os.Bundle',
    Intent: 'android.content.Intent',
    Context: 'android.content.Context',
    Log: 'android.util.Log',
    Toast: 'android.widget.Toast',
    View: 'android.view.View',
    Activity: 'android.app.Activity',
    ComponentActivity: 'androidx.activity.ComponentActivity',
    setContent: 'androidx.activity.compose.setContent',
    ViewModel: 'androidx.lifecycle.ViewModel',
    viewModelScope: 'androidx.lifecycle.viewModelScope',
    Composable: 'androidx.compose.runtime.Composable',
    remember: 'androidx.compose.runtime.remember',
    mutableStateOf: 'androidx.compose.runtime.mutableStateOf',
    LaunchedEffect: 'androidx.compose.runtime.LaunchedEffect',
    Modifier: 'androidx.compose.ui.Modifier',
    Color: 'androidx.compose.ui.graphics.Color',
    dp: 'androidx.compose.ui.unit.dp',
    sp: 'androidx.compose.ui.unit.sp',
    Column: 'androidx.compose.foundation.layout.Column',
    Row: 'androidx.compose.foundation.layout.Row',
    Box: 'androidx.compose.foundation.layout.Box',
    Spacer: 'androidx.compose.foundation.layout.Spacer',
    LazyColumn: 'androidx.compose.foundation.lazy.LazyColumn',
    Text: 'androidx.compose.material3.Text',
    Button: 'androidx.compose.material3.Button',
    Scaffold: 'androidx.compose.material3.Scaffold',
    Surface: 'androidx.compose.material3.Surface',
    MaterialTheme: 'androidx.compose.material3.MaterialTheme',
    CoroutineScope: 'kotlinx.coroutines.CoroutineScope',
    Dispatchers: 'kotlinx.coroutines.Dispatchers',
    launch: 'kotlinx.coroutines.launch',
    async: 'kotlinx.coroutines.async',
    withContext: 'kotlinx.coroutines.withContext',
    delay: 'kotlinx.coroutines.delay',
    Flow: 'kotlinx.coroutines.flow.Flow',
    StateFlow: 'kotlinx.coroutines.flow.StateFlow',
    MutableStateFlow: 'kotlinx.coroutines.flow.MutableStateFlow',
    asStateFlow: 'kotlinx.coroutines.flow.asStateFlow',
    flow: 'kotlinx.coroutines.flow.flow',
    File: 'java.io.File',
    UUID: 'java.util.UUID',
  };

  const IMPORT_SUGGESTIONS = [
    'android.os.Bundle',
    'android.content.Context',
    'android.content.Intent',
    'android.util.Log',
    'android.widget.Toast',
    'androidx.activity.ComponentActivity',
    'androidx.activity.compose.setContent',
    'androidx.compose.foundation.layout.*',
    'androidx.compose.foundation.lazy.LazyColumn',
    'androidx.compose.foundation.lazy.items',
    'androidx.compose.material3.*',
    'androidx.compose.runtime.*',
    'androidx.compose.ui.Modifier',
    'androidx.compose.ui.Alignment',
    'androidx.compose.ui.graphics.Color',
    'androidx.compose.ui.unit.dp',
    'androidx.compose.ui.unit.sp',
    'androidx.lifecycle.ViewModel',
    'androidx.lifecycle.viewModelScope',
    'kotlinx.coroutines.*',
    'kotlinx.coroutines.flow.*',
    'java.io.File',
    'java.util.UUID',
  ];

  // ── Lexer ────────────────────────────────────────────────────────────────
  function tokenizeKotlin(text) {
    const tokens = [];
    const errors = [];
    const n = text.length;
    let i = 0;

    while (i < n) {
      const ch = text[i];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        i++;
        continue;
      }

      // Line comment
      if (ch === '/' && text[i + 1] === '/') {
        const start = i;
        while (i < n && text[i] !== '\n') i++;
        tokens.push({ type: 'comment', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Nested block comment /* ... */
      if (ch === '/' && text[i + 1] === '*') {
        const start = i;
        let depth = 1;
        i += 2;
        while (i < n && depth > 0) {
          if (text[i] === '/' && text[i + 1] === '*') {
            depth++;
            i += 2;
          } else if (text[i] === '*' && text[i + 1] === '/') {
            depth--;
            i += 2;
          } else {
            i++;
          }
        }
        if (depth > 0) {
          errors.push({ start, end: Math.min(start + 2, n), message: 'Unclosed block comment `/*`.', code: 'unclosed-comment', severity: 1 });
        }
        tokens.push({ type: 'comment', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Raw triple-quoted string """..."""
      if (ch === '"' && text[i + 1] === '"' && text[i + 2] === '"') {
        const start = i;
        i += 3;
        let closed = false;
        while (i < n) {
          if (text[i] === '"' && text[i + 1] === '"' && text[i + 2] === '"') {
            i += 3;
            while (i < n && text[i] === '"') i++;
            closed = true;
            break;
          }
          i++;
        }
        if (!closed) {
          errors.push({ start, end: Math.min(start + 3, n), message: 'Unclosed raw string literal `"""`.', code: 'unclosed-string', severity: 1 });
        }
        tokens.push({ type: 'string', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Regular string "..."
      if (ch === '"') {
        const start = i;
        i++;
        let closed = false;
        while (i < n && text[i] !== '\n') {
          if (text[i] === '\\') {
            i += 2;
            continue;
          }
          if (text[i] === '"') {
            i++;
            closed = true;
            break;
          }
          i++;
        }
        if (!closed) {
          errors.push({ start, end: i, message: 'Unclosed string literal.', code: 'unclosed-string', severity: 1 });
        }
        tokens.push({ type: 'string', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Char literal 'a'
      if (ch === "'") {
        const start = i;
        i++;
        let closed = false;
        while (i < n && text[i] !== '\n') {
          if (text[i] === '\\') {
            i += 2;
            continue;
          }
          if (text[i] === "'") {
            i++;
            closed = true;
            break;
          }
          i++;
        }
        if (!closed) {
          errors.push({ start, end: i, message: 'Unclosed character literal.', code: 'unclosed-char', severity: 1 });
        }
        tokens.push({ type: 'char', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Backtick-escaped identifier `my test name`
      if (ch === '`') {
        const start = i;
        i++;
        while (i < n && text[i] !== '`' && text[i] !== '\n') i++;
        if (i < n && text[i] === '`') i++;
        tokens.push({ type: 'ident', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Annotation @Name
      if (ch === '@' && /[A-Za-z_]/.test(text[i + 1] || '')) {
        const start = i;
        i++;
        while (i < n && /[A-Za-z0-9_:]/.test(text[i])) i++;
        tokens.push({ type: 'annotation', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Numbers (hex, binary, floats, underscores, L/f/u suffixes)
      if (/[0-9]/.test(ch)) {
        const start = i;
        if (ch === '0' && (text[i + 1] === 'x' || text[i + 1] === 'X')) {
          i += 2;
          while (i < n && /[0-9a-fA-F_]/.test(text[i])) i++;
        } else if (ch === '0' && (text[i + 1] === 'b' || text[i + 1] === 'B')) {
          i += 2;
          while (i < n && /[01_]/.test(text[i])) i++;
        } else {
          while (i < n && /[0-9_]/.test(text[i])) i++;
          if (text[i] === '.' && /[0-9]/.test(text[i + 1] || '')) {
            i++;
            while (i < n && /[0-9_]/.test(text[i])) i++;
          }
          if (text[i] === 'e' || text[i] === 'E') {
            i++;
            if (text[i] === '+' || text[i] === '-') i++;
            while (i < n && /[0-9_]/.test(text[i])) i++;
          }
        }
        while (i < n && /[uUlLfFdD]/.test(text[i])) i++;
        tokens.push({ type: 'number', value: text.slice(start, i), start, end: i });
        continue;
      }

      // Identifiers / keywords
      if (/[A-Za-z_]/.test(ch)) {
        const start = i;
        while (i < n && /[A-Za-z0-9_]/.test(text[i])) i++;
        const val = text.slice(start, i);
        const type = KOTLIN_KEYWORDS.indexOf(val) !== -1 ? 'keyword' : 'ident';
        tokens.push({ type, value: val, start, end: i });
        continue;
      }

      // Multi-char operators
      const two = text.slice(i, i + 2);
      const three = text.slice(i, i + 3);
      if (three === '===' || three === '!==' || three === '..<') {
        tokens.push({ type: 'op', value: three, start: i, end: i + 3 });
        i += 3;
        continue;
      }
      if (
        two === '->' || two === '?.' || two === '?:' || two === '::' || two === '!!' ||
        two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' ||
        two === '||' || two === '..' || two === '+=' || two === '-=' || two === '*=' ||
        two === '/=' || two === '++' || two === '--'
      ) {
        tokens.push({ type: 'op', value: two, start: i, end: i + 2 });
        i += 2;
        continue;
      }

      tokens.push({ type: 'punct', value: ch, start: i, end: i + 1 });
      i++;
    }

    return { tokens, errors };
  }

  // ── Type Inference Helper ────────────────────────────────────────────────
  function inferTypeFromExpr(rawExpr, localTypes) {
    const expr = (rawExpr || '').trim();
    if (!expr) return null;
    if (/^"""|^"/.test(expr)) return 'String';
    if (/^'/.test(expr)) return 'Char';
    if (/^(true|false)\b/.test(expr)) return 'Boolean';
    if (/^-?[0-9_]+[uU]?[lL]\b/.test(expr)) return 'Long';
    if (/^-?[0-9_]+(\.[0-9_]+)?[fF]\b/.test(expr)) return 'Float';
    if (/^-?[0-9_]+\.[0-9_]+/.test(expr)) return 'Double';
    if (/^-?(0x[0-9a-fA-F_]+|0b[01_]+|[0-9_]+)\b/.test(expr)) return 'Int';
    if (/^(mutableListOf|arrayListOf)\s*[<(]/.test(expr)) return 'MutableList';
    if (/^(listOf|emptyList|buildList)\s*[<(]/.test(expr)) return 'List';
    if (/^(mutableMapOf|hashMapOf|linkedMapOf)\s*[<(]/.test(expr)) return 'MutableMap';
    if (/^(mapOf|emptyMap)\s*[<(]/.test(expr)) return 'Map';
    if (/^(mutableSetOf|hashSetOf)\s*[<(]/.test(expr)) return 'MutableSet';
    if (/^(setOf|emptySet)\s*[<(]/.test(expr)) return 'Set';
    if (/^MutableStateFlow\s*[<(]/.test(expr)) return 'MutableStateFlow';
    if (/\.asStateFlow\s*\(\s*\)/.test(expr)) return 'StateFlow';
    if (/^flow\s*\{/.test(expr)) return 'Flow';
    if (/^arrayOf\s*[<(]/.test(expr)) return 'Array';
    if (/^Modifier\b/.test(expr)) return 'Modifier';
    if (/^rememberCoroutineScope\s*\(/.test(expr)) return 'CoroutineScope';
    const ctorMatch = /^([A-Z][A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/.exec(expr);
    if (ctorMatch) return ctorMatch[1];
    if (localTypes && localTypes.has(expr)) return localTypes.get(expr);
    return null;
  }

  function extractPrecedingKdoc(text, offset) {
    const before = text.slice(Math.max(0, offset - 800), offset);
    const m = /\/\*\*([\s\S]*?)\*\/\s*(?:@[A-Za-z0-9_]+(?:\([^)]*\))?\s*)*$/.exec(before);
    if (!m) return '';
    return m[1]
      .split('\n')
      .map((l) => l.replace(/^\s*\*\s?/, '').trimEnd())
      .join('\n')
      .trim();
  }

  // ── Document Analyzer ────────────────────────────────────────────────────
  function analyzeDocument(uri, text) {
    const cached = analysisCache.get(uri);
    if (cached && cached.text === text) return cached.result;

    const offsets = buildLineOffsets(text);
    const { tokens, errors } = tokenizeKotlin(text);
    const diagnostics = [];
    const symbols = []; // flat declarations
    const outlineTree = [];
    const imports = [];
    const localTypes = new Map();
    const foldingRanges = [];
    const containerStack = []; // { sym, braceDepth }
    const identCounts = new Map();
    const reassignedVars = new Set();

    // Token-level error diagnostics
    for (const err of errors) {
      diagnostics.push({
        range: makeRange(offsets, err.start, err.end),
        severity: err.severity || 1,
        code: err.code,
        source: 'kotlin-lsp',
        message: err.message,
      });
    }

    // Count identifiers & detect bracket balance / folding / !! / trailing semicolons / reassignments
    const bracketStack = [];
    const matching = { '(': ')', '[': ']', '{': '}' };
    const openers = { ')': '(', ']': '[', '}': '{' };
    let importBlockStart = -1;
    let importBlockEnd = -1;

    const codeTokens = tokens.filter((t) => t.type !== 'comment');

    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx];
      if (tok.type === 'comment' && tok.value.startsWith('/*')) {
        const sLine = offsetToPos(offsets, tok.start).line;
        const eLine = offsetToPos(offsets, tok.end).line;
        if (eLine > sLine) foldingRanges.push({ startLine: sLine, endLine: eLine, kind: 'comment' });
      }
      if (tok.type === 'string' && tok.value.startsWith('"""')) {
        const sLine = offsetToPos(offsets, tok.start).line;
        const eLine = offsetToPos(offsets, tok.end).line;
        if (eLine > sLine) foldingRanges.push({ startLine: sLine, endLine: eLine, kind: 'region' });
      }
    }

    for (let i = 0; i < codeTokens.length; i++) {
      const tok = codeTokens[i];
      if (tok.type === 'ident') {
        identCounts.set(tok.value, (identCounts.get(tok.value) || 0) + 1);
        const next = codeTokens[i + 1];
        if (next && (next.value === '=' || next.value === '+=' || next.value === '-=' || next.value === '*=' || next.value === '/=' || next.value === '++' || next.value === '--')) {
          const prev = codeTokens[i - 1];
          if (!prev || (prev.value !== 'val' && prev.value !== 'var' && prev.value !== ',' && prev.value !== '(')) {
            reassignedVars.add(tok.value);
          }
        }
      }
      if (tok.type === 'op' && tok.value === '!!' && settings.nullSafetyHints) {
        diagnostics.push({
          range: makeRange(offsets, tok.start, tok.end),
          severity: 2,
          code: 'avoid-not-null-assertion',
          source: 'kotlin-lsp',
          message: 'Avoid non-null assertion `!!` — consider safe call `?.` or Elvis operator `?:` to prevent NullPointerException.',
        });
      }
      if (tok.type === 'punct' && (tok.value === '(' || tok.value === '[' || tok.value === '{')) {
        bracketStack.push(tok);
      } else if (tok.type === 'punct' && (tok.value === ')' || tok.value === ']' || tok.value === '}')) {
        const top = bracketStack[bracketStack.length - 1];
        if (top && top.value === openers[tok.value]) {
          bracketStack.pop();
          if (top.value === '{') {
            const sLine = offsetToPos(offsets, top.start).line;
            const eLine = offsetToPos(offsets, tok.end).line;
            if (eLine > sLine) foldingRanges.push({ startLine: sLine, endLine: eLine, kind: 'region' });
          }
        } else {
          diagnostics.push({
            range: makeRange(offsets, tok.start, tok.end),
            severity: 1,
            code: 'unmatched-bracket',
            source: 'kotlin-lsp',
            message: `Unmatched closing '${tok.value}'.`,
          });
        }
      }
    }

    for (const unclosed of bracketStack) {
      diagnostics.push({
        range: makeRange(offsets, unclosed.start, unclosed.end),
        severity: 1,
        code: 'unclosed-bracket',
        source: 'kotlin-lsp',
        message: `Unclosed '${unclosed.value}' — expected '${matching[unclosed.value]}'.`,
      });
    }

    // Line-based structural extraction (imports, declarations, semicolons, members)
    const lines = text.split('\n');
    const seenImports = new Set();
    let braceDepth = 0;

    function addSymbol(sym) {
      symbols.push(sym);
      while (containerStack.length && containerStack[containerStack.length - 1].braceDepth >= braceDepth) {
        containerStack.pop();
      }
      if (containerStack.length) {
        containerStack[containerStack.length - 1].sym.children.push(sym);
      } else {
        outlineTree.push(sym);
      }
    }

    let inBlockComment = false;
    let inRawStr = false;
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      const lineStart = offsets[lineIdx];
      const trimmed = line.trim();

      // Track multiline comments / raw strings roughly for line-level parser
      if (inRawStr) {
        if ((trimmed.match(/"""/g) || []).length % 2 === 1) inRawStr = false;
        continue;
      }
      if (inBlockComment) {
        if (trimmed.includes('*/')) inBlockComment = false;
        continue;
      }
      if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
        inBlockComment = true;
        continue;
      }
      if (trimmed.startsWith('//') || !trimmed) continue;

      // Redundant semicolon hint (outside `enum class` entries or multi-statement lines)
      if (/;\s*(\/\/.*)?$/.test(trimmed) && !/^enum\s+class\b/.test(trimmed) && !/;\s*[^/\s]/.test(trimmed)) {
        const semiPos = line.lastIndexOf(';');
        if (semiPos >= 0 && !/^[A-Z0-9_]+\s*(\([^)]*\))?\s*;$/.test(trimmed)) {
          diagnostics.push({
            range: makeRange(offsets, lineStart + semiPos, lineStart + semiPos + 1),
            severity: 4,
            code: 'redundant-semicolon',
            source: 'kotlin-lsp',
            message: 'Redundant semicolon in Kotlin.',
          });
        }
      }

      // Package
      const pkgM = /^package\s+([A-Za-z0-9_.]+)/.exec(trimmed);
      if (pkgM) {
        const nameOff = line.indexOf(pkgM[1]);
        addSymbol({
          name: pkgM[1],
          kind: 4, // Package
          detail: 'package',
          range: makeRange(offsets, lineStart, lineStart + line.length),
          selectionRange: makeRange(offsets, lineStart + nameOff, lineStart + nameOff + pkgM[1].length),
          children: [],
          uri,
        });
      }

      // Imports
      const impM = /^import\s+([A-Za-z0-9_.*]+)(?:\s+as\s+([A-Za-z0-9_]+))?/.exec(trimmed);
      if (impM) {
        if (importBlockStart === -1) importBlockStart = lineIdx;
        importBlockEnd = lineIdx;
        const fullPath = impM[1];
        const alias = impM[2] || fullPath.split('.').pop();
        const isStar = fullPath.endsWith('.*');
        if (seenImports.has(fullPath)) {
          diagnostics.push({
            range: makeRange(offsets, lineStart, lineStart + line.length),
            severity: 2,
            code: 'duplicate-import',
            source: 'kotlin-lsp',
            message: `Duplicate import '${fullPath}'.`,
          });
        } else {
          seenImports.add(fullPath);
        }
        imports.push({ fullPath, alias, isStar, lineIdx, start: lineStart, end: lineStart + line.length });
      }

      // Class / Interface / Object / Enum / Data Class / Sealed Class / Annotation Class / Value Class
      const clsM = /^(?:(?:public|private|protected|internal|abstract|open|final|sealed|data|enum|inner|annotation|value|expect|actual)\s+)*(class|interface|object)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(trimmed);
      if (clsM) {
        const kindWord = clsM[1];
        const name = clsM[2];
        const nameOff = line.indexOf(name);
        const symKind = kindWord === 'interface' ? 11 : trimmed.includes('enum class') ? 10 : 5;
        const sym = {
          name,
          kind: symKind,
          detail: trimmed.replace(/\s*\{.*$/, ''),
          doc: extractPrecedingKdoc(text, lineStart),
          range: makeRange(offsets, lineStart, lineStart + line.length),
          selectionRange: makeRange(offsets, lineStart + nameOff, lineStart + nameOff + name.length),
          children: [],
          uri,
          members: [],
        };
        addSymbol(sym);
        if (trimmed.includes('{')) {
          containerStack.push({ sym, braceDepth });
        }
        // Extract primary constructor val/var properties
        const ctorM = new RegExp(`\\b${name}\\s*(?:<[^>]*>)?\\s*(?:constructor\\s*)?\\(([^)]*)\\)`).exec(line);
        if (ctorM && ctorM[1]) {
          const propRe = /\b(val|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z0-9_<>?.,\s]+)/g;
          let pm;
          while ((pm = propRe.exec(ctorM[1])) !== null) {
            const pName = pm[2];
            const pType = pm[3].trim().replace(/,.*$/, '').trim();
            localTypes.set(pName, pType.replace(/\?$/, '').replace(/<.*$/, ''));
            sym.members.push({
              label: pName,
              kind: 10,
              detail: `${pm[1]} ${pName}: ${pType}`,
              insertText: pName,
              doc: `Property of \`${name}\`.`,
            });
          }
        }
      }

      // Companion object
      const compM = /^(?:(?:private|internal|public)\s+)?companion\s+object(?:\s+([A-Za-z_][A-Za-z0-9_]*))?/.exec(trimmed);
      if (compM && !clsM) {
        const name = compM[1] || 'Companion';
        const sym = {
          name,
          kind: 5,
          detail: 'companion object',
          range: makeRange(offsets, lineStart, lineStart + line.length),
          selectionRange: makeRange(offsets, lineStart, lineStart + Math.min(line.length, 16)),
          children: [],
          uri,
          members: [],
        };
        addSymbol(sym);
        if (trimmed.includes('{')) containerStack.push({ sym, braceDepth });
      }

      // Typealias
      const taM = /^(?:(?:public|private|internal)\s+)?typealias\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*=\s*(.+)$/.exec(trimmed);
      if (taM) {
        const name = taM[1];
        const nameOff = line.indexOf(name);
        addSymbol({
          name,
          kind: 5,
          detail: `typealias ${name} = ${taM[2]}`,
          doc: extractPrecedingKdoc(text, lineStart),
          range: makeRange(offsets, lineStart, lineStart + line.length),
          selectionRange: makeRange(offsets, lineStart + nameOff, lineStart + nameOff + name.length),
          children: [],
          uri,
        });
      }

      // Function / Method / Extension Function
      const fnM = /^(?:(?:public|private|protected|internal|override|open|final|abstract|inline|noinline|crossinline|infix|operator|tailrec|suspend|external|actual|expect)\s+)*fun\s+(?:<[^>]+>\s+)?(?:([A-Za-z_][A-Za-z0-9_<>?]*)\.)?([A-Za-z_][A-Za-z0-9_]*|`[^`]+`)\s*\(([^)]*)\)(?:\s*:\s*([A-Za-z0-9_<>?.() ->]+))?/.exec(trimmed);
      if (fnM) {
        const receiver = fnM[1] || '';
        const name = fnM[2];
        const rawParams = fnM[3] || '';
        const retType = (fnM[4] || 'Unit').replace(/\s*[{=].*$/, '').trim();
        const params = rawParams
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => p.replace(/^(?:vararg|noinline|crossinline)\s+/, ''));
        for (const p of params) {
          const pm = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z0-9_<>?]+)/.exec(p);
          if (pm) localTypes.set(pm[1], pm[2].replace(/\?$/, '').replace(/<.*$/, ''));
        }
        const nameOff = line.indexOf(name);
        const displayName = receiver ? `${receiver}.${name}` : name;
        const detail = `fun ${displayName}(${params.join(', ')}): ${retType}`;
        const fnSym = {
          name,
          displayName,
          receiver,
          params,
          returnType: retType,
          kind: containerStack.length ? 6 : 12,
          detail,
          doc: extractPrecedingKdoc(text, lineStart),
          range: makeRange(offsets, lineStart, lineStart + line.length),
          selectionRange: makeRange(offsets, lineStart + nameOff, lineStart + nameOff + name.length),
          children: [],
          uri,
        };
        addSymbol(fnSym);
        if (containerStack.length) {
          const parent = containerStack[containerStack.length - 1].sym;
          if (parent.members) {
            parent.members.push({
              label: name,
              kind: 2,
              detail,
              insertText: params.length ? `${name}($1)` : `${name}()`,
              params,
              doc: fnSym.doc || `Method of \`${parent.name}\`.`,
            });
          }
        }
      }

      // val / var declarations
      const varM = /^(?:(?:public|private|protected|internal|override|open|final|const|lateinit)\s+)*(val|var)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*:\s*([A-Za-z0-9_<>?.]+))?(?:\s*(?:=|by)\s*(.+))?$/.exec(trimmed);
      if (varM && !fnM) {
        const mutKind = varM[1];
        const name = varM[2];
        const explicitType = varM[3] ? varM[3].trim() : null;
        const initExpr = varM[4] ? varM[4].replace(/\/\/.*$/, '').trim() : '';
        const inferredType = explicitType || inferTypeFromExpr(initExpr, localTypes);
        if (inferredType) {
          localTypes.set(name, inferredType.replace(/\?$/, '').replace(/<.*$/, ''));
        }
        const nameOff = line.indexOf(name);
        const varSym = {
          name,
          mutKind,
          explicitType,
          inferredType,
          isLocal: braceDepth > 0 && containerStack.length === 0,
          braceDepth,
          kind: containerStack.length ? 7 : 13,
          detail: `${mutKind} ${name}: ${inferredType || 'Any'}`,
          doc: extractPrecedingKdoc(text, lineStart),
          range: makeRange(offsets, lineStart, lineStart + line.length),
          selectionRange: makeRange(offsets, lineStart + nameOff, lineStart + nameOff + name.length),
          children: [],
          uri,
        };
        addSymbol(varSym);
        if (containerStack.length && braceDepth === containerStack[containerStack.length - 1].braceDepth + 1) {
          const parent = containerStack[containerStack.length - 1].sym;
          if (parent.members) {
            parent.members.push({
              label: name,
              kind: 10,
              detail: varSym.detail,
              insertText: name,
              doc: varSym.doc || `Property of \`${parent.name}\`.`,
            });
          }
        }
      }

      // Update brace depth for next line
      const stripped = trimmed
        .replace(/\/\/.*$/, '')
        .replace(/"([^"\\]|\\.)*"/g, '""')
        .replace(/'([^'\\]|\\.)*'/g, "''");
      for (let k = 0; k < stripped.length; k++) {
        if (stripped[k] === '{') braceDepth++;
        else if (stripped[k] === '}') braceDepth = Math.max(0, braceDepth - 1);
      }
      if ((trimmed.match(/"""/g) || []).length % 2 === 1) inRawStr = true;
    }

    if (importBlockStart !== -1 && importBlockEnd > importBlockStart) {
      foldingRanges.push({ startLine: importBlockStart, endLine: importBlockEnd, kind: 'imports' });
    }

    // Unused imports & unused local / var-can-be-val diagnostics
    if (settings.unusedWarn) {
      for (const imp of imports) {
        if (imp.isStar || !imp.alias) continue;
        // Count occurrences outside the import line itself
        const total = identCounts.get(imp.alias) || 0;
        const inStringsOrAnnotations = text.includes(`@${imp.alias}`) || text.includes(`$${imp.alias}`);
        if (total <= 1 && !inStringsOrAnnotations) {
          diagnostics.push({
            range: makeRange(offsets, imp.start, imp.end),
            severity: 4,
            tags: [1],
            code: 'unused-import',
            source: 'kotlin-lsp',
            message: `Unused import '${imp.fullPath}'.`,
          });
        }
      }

      for (const sym of symbols) {
        if ((sym.kind === 13 || sym.kind === 7) && sym.mutKind) {
          if (sym.name.startsWith('_')) continue;
          const cnt = identCounts.get(sym.name) || 0;
          const usedInTemplate = text.includes(`$${sym.name}`) || text.includes(`\${${sym.name}`);
          if (sym.braceDepth > 0 && cnt <= 1 && !usedInTemplate) {
            diagnostics.push({
              range: sym.selectionRange,
              severity: 4,
              tags: [1],
              code: 'unused-variable',
              source: 'kotlin-lsp',
              message: `Variable '${sym.name}' is never used.`,
            });
          } else if (
            sym.mutKind === 'var' &&
            sym.braceDepth > 0 &&
            !sym.detail.includes('by ') &&
            !reassignedVars.has(sym.name)
          ) {
            diagnostics.push({
              range: sym.selectionRange,
              severity: 3,
              code: 'var-could-be-val',
              source: 'kotlin-lsp',
              message: `Variable '${sym.name}' is never reassigned and can be declared as 'val'.`,
            });
          }
        }
      }
    }

    const result = {
      uri,
      text,
      offsets,
      tokens,
      diagnostics: settings.diagnosticsEnable ? diagnostics : [],
      symbols,
      outlineTree,
      imports,
      localTypes,
      foldingRanges,
    };
    analysisCache.set(uri, { text, result });
    return result;
  }

  function getAnalysis(uri) {
    if (!uri) return null;
    const doc = docs.get(uri);
    if (doc) return analyzeDocument(uri, doc.text);
    const wsText = workspaceDocs.get(uri);
    if (typeof wsText === 'string') return analyzeDocument(uri, wsText);
    return null;
  }

  function getAllWorkspaceAnalyses() {
    const out = [];
    const seen = new Set();
    for (const [uri, doc] of docs.entries()) {
      seen.add(uri);
      out.push(analyzeDocument(uri, doc.text));
    }
    for (const [uri, text] of workspaceDocs.entries()) {
      if (seen.has(uri)) continue;
      out.push(analyzeDocument(uri, text));
    }
    return out;
  }

  function publishDiagnostics(uri) {
    const an = getAnalysis(uri);
    if (!an) return;
    sendNotification('textDocument/publishDiagnostics', {
      uri,
      diagnostics: an.diagnostics,
    });
  }

  function getWordAt(text, offset) {
    let start = offset;
    let end = offset;
    while (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1])) start--;
    while (end < text.length && /[A-Za-z0-9_]/.test(text[end])) end++;
    return { word: text.slice(start, end), start, end };
  }

  function resolveTypeMembers(typeName, allAnalyses) {
    const clean = (typeName || '').replace(/\?$/, '').replace(/<.*$/, '').trim();
    const result = [];
    const seen = new Set();
    const pushItem = (m) => {
      if (!seen.has(m.label)) {
        seen.add(m.label);
        result.push(m);
      }
    };

    // Builtin stdlib / Android / Compose types (with inheritance)
    let cur = clean;
    let guard = 0;
    while (cur && STD_TYPES[cur] && guard++ < 5) {
      for (const m of STD_TYPES[cur].members || []) pushItem(m);
      cur = STD_TYPES[cur].extends || '';
    }

    // User-defined types & extension functions across workspace
    for (const an of allAnalyses) {
      for (const sym of an.symbols) {
        if (sym.name === clean && sym.members) {
          for (const m of sym.members) pushItem(m);
        }
        if (sym.receiver === clean && (sym.kind === 12 || sym.kind === 6)) {
          pushItem({
            label: sym.name,
            kind: 2,
            detail: sym.detail,
            insertText: sym.params && sym.params.length ? `${sym.name}($1)` : `${sym.name}()`,
            params: sym.params,
            doc: sym.doc || `Extension function on \`${clean}\`.`,
          });
        }
      }
    }

    for (const s of SCOPE_MEMBERS) pushItem(s);
    return result;
  }

  // ── LSP Feature Handlers ─────────────────────────────────────────────────

  function handleCompletion(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return { isIncomplete: false, items: [] };

    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const lineStart = an.offsets[params.position.line] || 0;
    const linePrefix = an.text.slice(lineStart, offset);
    const items = [];
    const seen = new Set();

    const addItem = (item) => {
      const key = `${item.label}:${item.kind || 0}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };

    // 1. Import path completion
    const impPrefix = /^\s*import\s+([A-Za-z0-9_.]*)$/.exec(linePrefix);
    if (impPrefix) {
      const q = impPrefix[1];
      for (const sug of IMPORT_SUGGESTIONS) {
        if (!q || sug.toLowerCase().includes(q.toLowerCase())) {
          addItem({
            label: sug,
            kind: 9,
            detail: 'import',
            insertText: sug,
          });
        }
      }
      return { isIncomplete: false, items };
    }

    // 2. Annotation completion after '@'
    const annPrefix = /@([A-Za-z0-9_]*)$/.exec(linePrefix);
    if (annPrefix) {
      for (const ann of KOTLIN_ANNOTATIONS) {
        addItem({
          label: ann.label,
          kind: 7,
          detail: ann.detail,
          documentation: { kind: 'markdown', value: ann.doc },
          insertText: ann.label,
        });
      }
      return { isIncomplete: false, items };
    }

    // 3. Dot / Safe-call member completion (`expr.` or `expr?.`)
    const dotMatch = /([A-Za-z_][A-Za-z0-9_]*)\s*\??\.\s*([A-Za-z0-9_]*)$/.exec(linePrefix);
    if (dotMatch) {
      const receiverName = dotMatch[1];
      const allAnalyses = getAllWorkspaceAnalyses();
      const receiverType = an.localTypes.get(receiverName) || receiverName;
      const members = resolveTypeMembers(receiverType, allAnalyses);
      for (const m of members) {
        addItem({
          label: m.label,
          kind: m.kind || 2,
          detail: m.detail,
          documentation: m.doc ? { kind: 'markdown', value: m.doc } : undefined,
          insertText: m.insertText || m.label,
          insertTextFormat: m.insertText && m.insertText.includes('$') ? 2 : 1,
        });
      }
      // Postfix snippets
      const postfixes = [
        { label: 'notnull', detail: 'if (expr != null) { ... }', insertText: 'let { $0 }' },
        { label: 'println', detail: 'println(expr)', insertText: 'also { println(it) }' },
      ];
      for (const pf of postfixes) {
        addItem({ label: pf.label, kind: 15, detail: pf.detail, insertText: pf.insertText, insertTextFormat: 2 });
      }
      return { isIncomplete: false, items };
    }

    // 4. General identifier / keyword / stdlib / Android / Compose / workspace symbols
    const allAnalyses = getAllWorkspaceAnalyses();
    for (const wa of allAnalyses) {
      for (const sym of wa.symbols) {
        if (sym.kind === 4) continue; // skip package
        const isFn = sym.kind === 12 || sym.kind === 6;
        addItem({
          label: sym.name,
          kind: isFn ? 3 : sym.kind === 11 ? 8 : sym.kind === 5 ? 7 : 6,
          detail: sym.detail,
          documentation: sym.doc ? { kind: 'markdown', value: sym.doc } : undefined,
          insertText: isFn ? (sym.params && sym.params.length ? `${sym.name}($1)` : `${sym.name}()`) : sym.name,
          insertTextFormat: isFn && sym.params && sym.params.length ? 2 : 1,
        });
      }
    }

    for (const fn of STD_FUNCTIONS) {
      addItem({
        label: fn.label,
        kind: fn.kind,
        detail: fn.detail,
        documentation: { kind: 'markdown', value: fn.doc },
        insertText: fn.insertText,
        insertTextFormat: fn.insertText.includes('$') ? 2 : 1,
      });
    }

    if (settings.androidSupport) {
      for (const cf of ANDROID_COMPOSE_FUNCTIONS) {
        addItem({
          label: cf.label,
          kind: cf.kind,
          detail: `${cf.detail} (${cf.autoImport})`,
          documentation: { kind: 'markdown', value: cf.doc },
          insertText: cf.insertText,
          insertTextFormat: cf.insertText.includes('$') ? 2 : 1,
        });
      }
    }

    for (const tName of Object.keys(STD_TYPES)) {
      addItem({
        label: tName,
        kind: 7,
        detail: KNOWN_AUTO_IMPORTS[tName] || `kotlin.${tName}`,
        documentation: { kind: 'markdown', value: STD_TYPES[tName].doc },
        insertText: tName,
      });
    }

    for (const prim of KOTLIN_PRIMITIVES) {
      addItem({ label: prim, kind: 7, detail: `kotlin.${prim}`, insertText: prim });
    }

    for (const kw of KOTLIN_KEYWORDS) {
      addItem({
        label: kw,
        kind: 14,
        detail: 'keyword',
        documentation: KEYWORD_DOCS[kw] ? { kind: 'markdown', value: KEYWORD_DOCS[kw] } : undefined,
        insertText: kw,
      });
    }

    return { isIncomplete: false, items };
  }

  function handleHover(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return null;

    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const { word, start, end } = getWordAt(an.text, offset);
    if (!word) return null;
    const range = makeRange(an.offsets, start, end);

    // Keyword hover
    if (KEYWORD_DOCS[word]) {
      return {
        range,
        contents: { kind: 'markdown', value: `\`\`\`kotlin\n${word}\n\`\`\`\n\n${KEYWORD_DOCS[word]}` },
      };
    }

    // Annotation hover
    const ann = KOTLIN_ANNOTATIONS.find((a) => a.label === word);
    if (ann && an.text[start - 1] === '@') {
      return {
        range,
        contents: { kind: 'markdown', value: `\`\`\`kotlin\n@${ann.label} // ${ann.detail}\n\`\`\`\n\n${ann.doc}` },
      };
    }

    // Workspace symbol hover
    const allAnalyses = getAllWorkspaceAnalyses();
    for (const wa of allAnalyses) {
      const sym = wa.symbols.find((s) => s.name === word);
      if (sym) {
        const md = [`\`\`\`kotlin\n${sym.detail || sym.name}\n\`\`\``];
        if (sym.doc) md.push(sym.doc);
        return { range, contents: { kind: 'markdown', value: md.join('\n\n') } };
      }
    }

    // Stdlib / Compose function hover
    const stdFn = STD_FUNCTIONS.find((f) => f.label === word) || ANDROID_COMPOSE_FUNCTIONS.find((f) => f.label === word);
    if (stdFn) {
      return {
        range,
        contents: { kind: 'markdown', value: `\`\`\`kotlin\n${stdFn.detail}\n\`\`\`\n\n${stdFn.doc}` },
      };
    }

    // Stdlib / Android type hover
    if (STD_TYPES[word]) {
      return {
        range,
        contents: { kind: 'markdown', value: `\`\`\`kotlin\nclass ${word}\n\`\`\`\n\n${STD_TYPES[word].doc}` },
      };
    }

    // Member hover after dot
    const beforeDot = an.text.slice(Math.max(0, start - 60), start);
    const dm = /([A-Za-z_][A-Za-z0-9_]*)\s*\??\.\s*$/.exec(beforeDot);
    if (dm) {
      const rType = an.localTypes.get(dm[1]) || dm[1];
      const members = resolveTypeMembers(rType, allAnalyses);
      const m = members.find((x) => x.label === word);
      if (m) {
        return {
          range,
          contents: { kind: 'markdown', value: `\`\`\`kotlin\n${m.detail}\n\`\`\`\n\n${m.doc || ''}` },
        };
      }
    }

    // Inferred local variable type hover
    if (an.localTypes.has(word)) {
      return {
        range,
        contents: { kind: 'markdown', value: `\`\`\`kotlin\nval ${word}: ${an.localTypes.get(word)}\n\`\`\`` },
      };
    }

    return null;
  }

  function handleSignatureHelp(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return null;

    const offset = posToOffset(an.offsets, an.text.length, params.position);
    let depth = 0;
    let activeParam = 0;
    let openIdx = -1;
    for (let i = offset - 1; i >= Math.max(0, offset - 300); i--) {
      const ch = an.text[i];
      if (ch === ')' || ch === ']' || ch === '}') depth++;
      else if (ch === '(' || ch === '[' || ch === '{') {
        if (depth === 0 && ch === '(') {
          openIdx = i;
          break;
        }
        depth = Math.max(0, depth - 1);
      } else if (ch === ',' && depth === 0) {
        activeParam++;
      }
    }
    if (openIdx === -1) return null;

    const beforeParen = an.text.slice(Math.max(0, openIdx - 80), openIdx).trimEnd();
    const callM = /(?:([A-Za-z_][A-Za-z0-9_]*)\s*\??\.\s*)?([A-Za-z_][A-Za-z0-9_]*)$/.exec(beforeParen);
    if (!callM) return null;
    const receiver = callM[1];
    const fnName = callM[2];

    let sig = null;
    const allAnalyses = getAllWorkspaceAnalyses();
    if (receiver) {
      const rType = an.localTypes.get(receiver) || receiver;
      const members = resolveTypeMembers(rType, allAnalyses);
      sig = members.find((m) => m.label === fnName);
    } else {
      for (const wa of allAnalyses) {
        const s = wa.symbols.find((x) => x.name === fnName && (x.kind === 12 || x.kind === 6));
        if (s) {
          sig = { detail: s.detail, params: s.params || [], doc: s.doc };
          break;
        }
      }
      if (!sig) sig = STD_FUNCTIONS.find((f) => f.label === fnName) || ANDROID_COMPOSE_FUNCTIONS.find((f) => f.label === fnName);
    }
    if (!sig) return null;

    const pList = (sig.params || []).map((p) => ({ label: p }));
    return {
      signatures: [
        {
          label: sig.detail,
          documentation: sig.doc ? { kind: 'markdown', value: sig.doc } : undefined,
          parameters: pList,
        },
      ],
      activeSignature: 0,
      activeParameter: Math.min(activeParam, Math.max(0, pList.length - 1)),
    };
  }

  function handleDefinition(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return null;
    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const { word } = getWordAt(an.text, offset);
    if (!word) return null;

    const results = [];
    for (const wa of getAllWorkspaceAnalyses()) {
      for (const sym of wa.symbols) {
        if (sym.name === word) {
          results.push({ uri: wa.uri, range: sym.selectionRange });
        }
      }
    }
    return results.length === 1 ? results[0] : results.length ? results : null;
  }

  function handleReferences(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return [];
    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const { word } = getWordAt(an.text, offset);
    if (!word) return [];

    const locs = [];
    for (const wa of getAllWorkspaceAnalyses()) {
      for (const tok of wa.tokens) {
        if (tok.type === 'ident' && tok.value === word) {
          locs.push({ uri: wa.uri, range: makeRange(wa.offsets, tok.start, tok.end) });
        }
      }
    }
    return locs;
  }

  function handleDocumentHighlight(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return [];
    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const { word } = getWordAt(an.text, offset);
    if (!word) return [];

    const highlights = [];
    for (const tok of an.tokens) {
      if (tok.type === 'ident' && tok.value === word) {
        highlights.push({ range: makeRange(an.offsets, tok.start, tok.end), kind: 1 });
      }
    }
    return highlights;
  }

  function handlePrepareRename(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return null;
    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const { word, start, end } = getWordAt(an.text, offset);
    if (!word || KOTLIN_KEYWORDS.indexOf(word) !== -1) return null;
    return { range: makeRange(an.offsets, start, end), placeholder: word };
  }

  function handleRename(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an || !params.newName) return null;
    const offset = posToOffset(an.offsets, an.text.length, params.position);
    const { word } = getWordAt(an.text, offset);
    if (!word || KOTLIN_KEYWORDS.indexOf(word) !== -1) return null;

    const changes = {};
    for (const wa of getAllWorkspaceAnalyses()) {
      const edits = [];
      for (const tok of wa.tokens) {
        if (tok.type === 'ident' && tok.value === word) {
          edits.push({ range: makeRange(wa.offsets, tok.start, tok.end), newText: params.newName });
        }
      }
      if (edits.length) changes[wa.uri] = edits;
    }
    return { changes };
  }

  function handleCodeAction(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return [];

    const actions = [];
    const ctxDiags = (params.context && params.context.diagnostics) || [];
    const lines = an.text.split('\n');

    for (const d of ctxDiags) {
      if (d.code === 'unused-import' || d.code === 'duplicate-import') {
        const lineNum = d.range.start.line;
        actions.push({
          title: d.code === 'duplicate-import' ? 'Remove duplicate import' : 'Remove unused import',
          kind: 'quickfix',
          diagnostics: [d],
          edit: {
            changes: {
              [uri]: [
                {
                  range: {
                    start: { line: lineNum, character: 0 },
                    end: { line: lineNum + 1, character: 0 },
                  },
                  newText: '',
                },
              ],
            },
          },
        });
      } else if (d.code === 'var-could-be-val') {
        const lineNum = d.range.start.line;
        const lineText = lines[lineNum] || '';
        const varIdx = lineText.search(/\bvar\b/);
        if (varIdx >= 0) {
          actions.push({
            title: "Change 'var' to 'val'",
            kind: 'quickfix',
            diagnostics: [d],
            edit: {
              changes: {
                [uri]: [
                  {
                    range: {
                      start: { line: lineNum, character: varIdx },
                      end: { line: lineNum, character: varIdx + 3 },
                    },
                    newText: 'val',
                  },
                ],
              },
            },
          });
        }
      } else if (d.code === 'redundant-semicolon') {
        actions.push({
          title: 'Remove redundant semicolon',
          kind: 'quickfix',
          diagnostics: [d],
          edit: {
            changes: {
              [uri]: [{ range: d.range, newText: '' }],
            },
          },
        });
      } else if (d.code === 'avoid-not-null-assertion') {
        actions.push({
          title: "Replace '!!' with safe call '?'",
          kind: 'quickfix',
          diagnostics: [d],
          edit: {
            changes: {
              [uri]: [{ range: d.range, newText: '?' }],
            },
          },
        });
      }
    }

    // Auto-import quick fix for known Kotlin/Coroutines/Android/Compose identifier under cursor
    if (params.range) {
      const offset = posToOffset(an.offsets, an.text.length, params.range.start);
      const { word } = getWordAt(an.text, offset);
      const fqcn = KNOWN_AUTO_IMPORTS[word];
      if (fqcn) {
        const alreadyImported = an.imports.some(
          (imp) => imp.fullPath === fqcn || (imp.isStar && fqcn.startsWith(imp.fullPath.slice(0, -1))),
        );
        if (!alreadyImported) {
          let insertLine = 0;
          if (an.imports.length) {
            insertLine = an.imports[an.imports.length - 1].lineIdx + 1;
          } else {
            const pkgLine = lines.findIndex((l) => /^\s*package\s+/.test(l));
            if (pkgLine >= 0) insertLine = pkgLine + 1;
          }
          actions.push({
            title: `Import '${fqcn}'`,
            kind: 'quickfix',
            edit: {
              changes: {
                [uri]: [
                  {
                    range: { start: { line: insertLine, character: 0 }, end: { line: insertLine, character: 0 } },
                    newText: `import ${fqcn}\n`,
                  },
                ],
              },
            },
          });
        }
      }
    }

    return actions;
  }

  function handleInlayHints(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return [];

    const hints = [];
    const startLine = (params.range && params.range.start && params.range.start.line) || 0;
    const endLine = (params.range && params.range.end && params.range.end.line) || an.offsets.length;

    // 1. Variable type inlay hints
    if (settings.inlayTypeHints) {
      for (const sym of an.symbols) {
        if (!sym.mutKind || sym.explicitType || !sym.inferredType) continue;
        const ln = sym.selectionRange.end.line;
        if (ln < startLine || ln > endLine) continue;
        hints.push({
          position: sym.selectionRange.end,
          label: `: ${sym.inferredType}`,
          kind: 1, // Type
          paddingLeft: false,
          paddingRight: true,
        });
      }
    }

    // 2. Parameter name inlay hints at call sites
    if (settings.inlayParamHints) {
      const fnMap = new Map();
      for (const wa of getAllWorkspaceAnalyses()) {
        for (const sym of wa.symbols) {
          if ((sym.kind === 12 || sym.kind === 6) && sym.params && sym.params.length) {
            fnMap.set(sym.name, sym.params.map((p) => p.split(':')[0].trim()));
          }
        }
      }
      for (const sf of STD_FUNCTIONS) {
        if (sf.params && !fnMap.has(sf.label)) {
          fnMap.set(sf.label, sf.params.map((p) => p.split(':')[0].replace(/^vararg\s+/, '').trim()));
        }
      }
      const lines = an.text.split('\n');
      for (let ln = startLine; ln <= Math.min(endLine, lines.length - 1); ln++) {
        const line = lines[ln];
        if (/^\s*(fun|class|interface|object|import|package)\b/.test(line)) continue;
        const callRe = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(([^()]{1,120})\)/g;
        let m;
        while ((m = callRe.exec(line)) !== null) {
          const pNames = fnMap.get(m[1]);
          if (!pNames || !pNames.length) continue;
          const argsStr = m[2];
          const argsBase = m.index + m[0].indexOf('(') + 1;
          let argStart = 0;
          let argIdx = 0;
          for (let j = 0; j <= argsStr.length; j++) {
            if (j === argsStr.length || argsStr[j] === ',') {
              const seg = argsStr.slice(argStart, j);
              const trimmedSeg = seg.trim();
              if (trimmedSeg && !trimmedSeg.includes('=') && pNames[argIdx] && trimmedSeg !== pNames[argIdx]) {
                const leadSpaces = seg.length - seg.trimStart().length;
                hints.push({
                  position: { line: ln, character: argsBase + argStart + leadSpaces },
                  label: `${pNames[argIdx]} =`,
                  kind: 2, // Parameter
                  paddingRight: true,
                });
              }
              argStart = j + 1;
              argIdx++;
            }
          }
        }
      }
    }

    return hints;
  }

  const SEMANTIC_TOKEN_TYPES = [
    'namespace', 'type', 'class', 'enum', 'interface', 'struct', 'typeParameter',
    'parameter', 'variable', 'property', 'function', 'method', 'keyword',
    'comment', 'string', 'number', 'operator', 'decorator',
  ];

  function handleSemanticTokens(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return { data: [] };

    const declaredTypes = new Set(KOTLIN_PRIMITIVES.concat(Object.keys(STD_TYPES)));
    const declaredFns = new Set(STD_FUNCTIONS.map((f) => f.label).concat(ANDROID_COMPOSE_FUNCTIONS.map((f) => f.label)));
    for (const sym of an.symbols) {
      if (sym.kind === 5 || sym.kind === 10 || sym.kind === 11) declaredTypes.add(sym.name);
      if (sym.kind === 12 || sym.kind === 6) declaredFns.add(sym.name);
    }

    const data = [];
    let prevLine = 0;
    let prevChar = 0;

    for (let i = 0; i < an.tokens.length; i++) {
      const tok = an.tokens[i];
      let typeIdx = -1;
      if (tok.type === 'annotation') typeIdx = 17; // decorator
      else if (tok.type === 'ident') {
        if (declaredTypes.has(tok.value) || /^[A-Z][A-Za-z0-9_]*$/.test(tok.value)) typeIdx = 2; // class/type
        else if (declaredFns.has(tok.value) || (an.tokens[i + 1] && an.tokens[i + 1].value === '(')) typeIdx = 10; // function
      }
      if (typeIdx === -1) continue;

      const pos = offsetToPos(an.offsets, tok.start);
      const len = tok.end - tok.start;
      if (len <= 0 || an.text.slice(tok.start, tok.end).includes('\n')) continue;

      const deltaLine = pos.line - prevLine;
      const deltaStart = deltaLine === 0 ? pos.character - prevChar : pos.character;
      data.push(deltaLine, deltaStart, len, typeIdx, 0);
      prevLine = pos.line;
      prevChar = pos.character;
    }

    return { data };
  }

  function handleFormatting(params) {
    const uri = params && params.textDocument && params.textDocument.uri;
    const an = getAnalysis(uri);
    if (!an) return [];

    const tabSize = (params.options && params.options.tabSize) || settings.tabSize || 4;
    const unit = ' '.repeat(Math.max(2, tabSize));
    const lines = an.text.replace(/\r\n/g, '\n').split('\n');
    let indent = 0;
    let inRaw = false;
    const out = [];

    for (const rawLine of lines) {
      if (inRaw) {
        out.push(rawLine);
        if ((rawLine.match(/"""/g) || []).length % 2 === 1) inRaw = false;
        continue;
      }
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (out.length && out[out.length - 1] !== '') out.push('');
        continue;
      }
      if (/^[}\])]/.test(trimmed)) indent = Math.max(0, indent - 1);
      const isContDot = /^\??\./.test(trimmed);
      out.push(unit.repeat(indent + (isContDot ? 1 : 0)) + trimmed);
      if ((trimmed.match(/"""/g) || []).length % 2 === 1) {
        inRaw = true;
        continue;
      }
      const stripped = trimmed.replace(/\/\/.*$/, '').replace(/"([^"\\]|\\.)*"/g, '""').replace(/'([^'\\]|\\.)*'/g, "''");
      const opens = (stripped.match(/[{\[(]/g) || []).length;
      const closes = (stripped.match(/[}\])]/g) || []).length;
      const startsClose = /^[}\])]/.test(trimmed);
      if (opens > closes) indent += startsClose ? opens - closes + 1 : opens - closes;
      else if (closes > opens && !startsClose) indent = Math.max(0, indent - (closes - opens));
    }

    const formatted = out.join('\n').trimEnd() + '\n';
    if (formatted === an.text) return [];
    const lastLine = Math.max(0, lines.length - 1);
    return [
      {
        range: {
          start: { line: 0, character: 0 },
          end: { line: lastLine, character: lines[lastLine].length },
        },
        newText: formatted,
      },
    ];
  }

  function applySettings(raw) {
    if (!raw || typeof raw !== 'object') return;
    const k = raw.kotlin || raw;
    if (k.diagnostics) {
      if (typeof k.diagnostics.enabled === 'boolean') settings.diagnosticsEnable = k.diagnostics.enabled;
      if (typeof k.diagnostics.unused === 'boolean') settings.unusedWarn = k.diagnostics.unused;
      if (typeof k.diagnostics.nullSafetyHints === 'boolean') settings.nullSafetyHints = k.diagnostics.nullSafetyHints;
    }
    if (k.completion && typeof k.completion.androidSupport === 'boolean') {
      settings.androidSupport = k.completion.androidSupport;
    }
    if (k.inlayHints) {
      if (typeof k.inlayHints.typeHints === 'boolean') settings.inlayTypeHints = k.inlayHints.typeHints;
      if (typeof k.inlayHints.parameterHints === 'boolean') settings.inlayParamHints = k.inlayHints.parameterHints;
    }
    if (k.formatting && typeof k.formatting.tabSize === 'number') {
      settings.tabSize = k.formatting.tabSize;
    }
  }

  // ── JSON-RPC 2.0 Message Dispatch ────────────────────────────────────────
  self.onmessage = function (ev) {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== 'object') return;
    const { id, method, params } = msg;

    try {
      switch (method) {
        case 'initialize':
          applySettings(params && params.initializationOptions);
          sendResult(id, {
            capabilities: {
              textDocumentSync: { openClose: true, change: 1, save: { includeText: true } },
              completionProvider: { triggerCharacters: ['.', '@', ':', '?'], resolveProvider: false },
              hoverProvider: true,
              signatureHelpProvider: { triggerCharacters: ['(', ','] },
              definitionProvider: true,
              referencesProvider: true,
              documentHighlightProvider: true,
              documentSymbolProvider: true,
              renameProvider: { prepareProvider: true },
              foldingRangeProvider: true,
              codeActionProvider: { codeActionKinds: ['quickfix', 'source.organizeImports'] },
              documentFormattingProvider: true,
              inlayHintProvider: true,
              semanticTokensProvider: {
                legend: { tokenTypes: SEMANTIC_TOKEN_TYPES, tokenModifiers: [] },
                full: true,
              },
            },
            serverInfo: { name: 'mscode-kotlin-worker-lsp', version: '1.0.0' },
          });
          break;
        case 'initialized':
          break;
        case 'shutdown':
          sendResult(id, null);
          break;
        case 'exit':
          self.close();
          break;
        case 'workspace/didChangeConfiguration':
          applySettings(params && params.settings);
          analysisCache.clear();
          for (const uri of docs.keys()) publishDiagnostics(uri);
          break;
        case 'mscode/syncFiles': {
          const files = (params && params.files) || [];
          for (const f of files) {
            if (f && f.uri && typeof f.content === 'string') {
              workspaceDocs.set(f.uri, f.content);
              analysisCache.delete(f.uri);
            }
          }
          break;
        }
        case 'textDocument/didOpen': {
          const td = params && params.textDocument;
          if (td && td.uri) {
            docs.set(td.uri, { uri: td.uri, text: td.text || '', version: td.version || 1 });
            analysisCache.delete(td.uri);
            publishDiagnostics(td.uri);
          }
          break;
        }
        case 'textDocument/didChange': {
          const td = params && params.textDocument;
          const changes = params && params.contentChanges;
          if (td && td.uri && Array.isArray(changes) && changes.length) {
            const nextText = changes[changes.length - 1].text;
            docs.set(td.uri, { uri: td.uri, text: nextText, version: td.version || 1 });
            analysisCache.delete(td.uri);
            publishDiagnostics(td.uri);
          }
          break;
        }
        case 'textDocument/didSave': {
          const td = params && params.textDocument;
          if (td && td.uri) {
            if (typeof params.text === 'string') {
              const cur = docs.get(td.uri);
              docs.set(td.uri, { uri: td.uri, text: params.text, version: (cur && cur.version) || 1 });
              analysisCache.delete(td.uri);
            }
            publishDiagnostics(td.uri);
          }
          break;
        }
        case 'textDocument/didClose': {
          const td = params && params.textDocument;
          if (td && td.uri) {
            docs.delete(td.uri);
            sendNotification('textDocument/publishDiagnostics', { uri: td.uri, diagnostics: [] });
          }
          break;
        }
        case 'textDocument/completion':
          sendResult(id, handleCompletion(params));
          break;
        case 'textDocument/hover':
          sendResult(id, handleHover(params));
          break;
        case 'textDocument/signatureHelp':
          sendResult(id, handleSignatureHelp(params));
          break;
        case 'textDocument/definition':
          sendResult(id, handleDefinition(params));
          break;
        case 'textDocument/references':
          sendResult(id, handleReferences(params));
          break;
        case 'textDocument/documentHighlight':
          sendResult(id, handleDocumentHighlight(params));
          break;
        case 'textDocument/documentSymbol': {
          const an = getAnalysis(params && params.textDocument && params.textDocument.uri);
          sendResult(id, an ? an.outlineTree : []);
          break;
        }
        case 'textDocument/prepareRename':
          sendResult(id, handlePrepareRename(params));
          break;
        case 'textDocument/rename':
          sendResult(id, handleRename(params));
          break;
        case 'textDocument/foldingRange': {
          const an = getAnalysis(params && params.textDocument && params.textDocument.uri);
          sendResult(id, an ? an.foldingRanges : []);
          break;
        }
        case 'textDocument/codeAction':
          sendResult(id, handleCodeAction(params));
          break;
        case 'textDocument/formatting':
          sendResult(id, handleFormatting(params));
          break;
        case 'textDocument/inlayHint':
          sendResult(id, handleInlayHints(params));
          break;
        case 'textDocument/semanticTokens/full':
          sendResult(id, handleSemanticTokens(params));
          break;
        default:
          if (id != null) sendResult(id, null);
      }
    } catch (err) {
      if (id != null) sendError(id, -32603, err && err.message ? err.message : String(err));
    }
  };
}

export const KOTLIN_WORKER_CODE = `(${kotlinLspWorkerMain.toString()})();`;
