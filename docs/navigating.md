---
title: "Navigating"
description: "Navigate Java objects and serialized JSON or YAML with JSONPath, JSON Pointer, compiled navigation, and streaming navigation."
---

# Navigating

SJF4J brings **JSONPath (RFC 9535)** and **JSON Pointer (RFC 6901)** navigation to Java objects and serialized input. Runtime and Compiled Navigation operate on supported OBNT models; Streaming Navigation applies paths directly to serialized JSON or YAML without first building a complete document tree.

Choose Runtime Navigation for dynamic expressions, Compiled Navigation for build-time-known paths over Java objects and OBNT nodes, or Streaming Navigation for direct navigation of serialized input. Compiled and Streaming Navigation share the `@CompiledNavigator` declaration, but use different execution models.

## Runtime Navigation

Parse a path once and reuse it across different object representations:

```java
JsonPath path = JsonPath.parse("$.address.city");

String city1 = path.get(user, String.class);
String city2 = path.get(map, String.class);
String city3 = path.get(jsonObject, String.class);
```

`JsonPath.parse()` accepts JSONPath expressions and slash-prefixed JSON Pointers. Use `JsonPointer.parse()` for exact Pointer syntax without trimming whitespace. Parse stable expressions once and reuse the resulting path across root objects.

## Querying

### Get, Find, and Eval

| API | Purpose | Result |
| --- | --- | --- |
| `getNode(root)` | Read a single location without conversion | Node value or `null` |
| `get(root, Type.class)` | Read one value with strict conversion | Typed value or `null` |
| `getAs(root, Type.class)` | Read one value with lenient conversion | Converted value |
| `find(root, Type.class)` | Collect matching locations with strict conversion | `List<T>` |
| `findAs(root, Type.class)` | Collect matches with lenient conversion | `List<T>` |
| `eval(root, Type.class)` / `evalAs(root, Type.class)` | Evaluate and convert a value or function result | Typed result |
| `contains(root)` | Check whether a location exists, even if its value is `null` | `boolean` |
| `hasNonNull(root)` | Check for an existing non-null value | `boolean` |

```java
String name = JsonPath.parse("$.name").get(user, String.class);

List<String> names = JsonPath.parse("$.friends[*].name")
        .find(user, String.class);

List<String> adults = JsonPath.parse("$.friends[?@.age >= 18].name")
        .find(user, String.class);

Integer count = JsonPath.parse("$.friends.count()")
        .eval(user, Integer.class);
```

Single-location getters and presence checks address one location. Use `find()` or `findAs()` for wildcard, union, slice, descendant and filter selections, and `eval()` or `evalAs()` for terminal functions. A single-location path can also be used with `find()`.

### Typed access {#typed-access}

`get()`, `find()` and `eval()` use strict SJF4J conversion; their `As` variants allow lenient conversion. Dedicated scalar getters support common types. For example, when a document stores a numeric field as a string:

```java
JsonObject doc = JsonObject.of("age", "18");
JsonPath age = JsonPath.parse("$.age");

String text = age.getString(doc);    // "18"
Integer number = age.getAsInt(doc);  // 18
// age.getInt(doc) rejects the string value
```

Use `getList(root, Element.class)` or `getMap(root, Value.class)` when one location contains a collection. Lenient conversion is not an error-suppression policy: incompatible conversions may still fail. See [Modeling](/docs/modeling) for shared conversion semantics.

### Missing values and result shape {#missing-values-and-result-shape}

```java
JsonObject doc = JsonObject.of("name", null);
JsonPath name = JsonPath.parse("$.name");
JsonPath age = JsonPath.parse("$.age");

name.getNode(doc);             // null
name.contains(doc);            // true
name.hasNonNull(doc);          // false
age.contains(doc);             // false
age.getInt(doc, 0);             // 0
name.find(doc, Object.class);  // [null]
age.find(doc, Object.class);   // []
```

Single-location getters return Java null for both missing and explicitly null locations. `contains()` distinguishes them. Default-value getters use the default for either case, not for incompatible types. `find()` preserves present-null matches and omits missing locations, always returning a list.

`eval()` converts the evaluated result to the requested type. Non-function multi-match queries produce a list before conversion; a one-element list can be unwrapped for a non-collection, non-array target. Use `find()` when match cardinality must be preserved even for one match. Terminal functions have their own result semantics (see [SJF4J Extensions](#sjf4j-extensions)).

Runtime navigation traverses [Optional](/docs/modeling#optional) contents directly. Raw reads preserve the wrapper; typed and defaulted reads follow its JSON meaning.

## Mutating

All path writes mutate the existing root graph. They do not replace the root reference.

| Method | Behavior |
| --- | --- |
| `put()` | Write when the final parent exists; otherwise fail |
| `putIfParentPresent()` | Skip the write when the final parent is missing or null |
| `ensurePut()` | Create missing intermediate containers and write |
| `ensurePutIfAbsent()` | Create as needed; write only when the target is missing or null |
| `compute()` | Compute a value for each matched parent |
| `add()` | Upsert an object member or insert an array element |
| `replace()` | Replace an existing target only |
| `removeIfPresent()` | Remove a removable member or element |

### Creating missing containers {#creating-missing-containers}

```java
JsonObject doc = new JsonObject();

JsonPath.parse("$.settings.theme").ensurePut(doc, "dark");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "en");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "zh");
// language remains "en"

JsonPath.parse("$.tags[+]").ensurePut(doc, "java");
JsonPath.parse("$.tags[+]").put(doc, "json");
// tags: ["java", "json"]
```

`put()` does not create parents; `ensurePut()` does. A missing or null intermediate value may be created based on the declared Java type and the next selector. Ordinary POJO properties must be writable and concrete intermediate types must be constructible. A root object must already exist. A fixed-size Java array cannot be extended.

`ensurePutIfAbsent()` treats missing and null as absent. It returns the existing non-null value when no write occurs. Append selectors always append.

`ensurePut()` can also initialize a missing container inside an Optional, provided the owning property is writable and the content type is constructible.

### Replacing, inserting and removing {#replacing-inserting-and-removing}

```java
JsonArray tags = JsonArray.of("java", "json");

JsonPath.parse("$[0]").put(tags, "jvm");
// ["jvm", "json"]

JsonPath.parse("$[0]").add(tags, "data");
// ["data", "jvm", "json"]

JsonPath.parse("$[-1]").removeIfPresent(tags);
// ["data", "jvm"]
```

For list-like targets, `put()` replaces an existing element or appends at index equal to size. `add()` inserts and shifts subsequent elements; sparse indexes are not supported. `replace()` requires an existing location, including a location containing null. `removeIfPresent()` skips missing parents and removable missing object members; out-of-range array indexes may still fail.

Declared POJO properties cannot be removed; setting a nullable property to null is a write, not a removal. Java arrays allow in-range replacement, not insertion or removal. Set-like containers do not support positional insertion or removal. See [Modeling](/docs/modeling) for model mutation rules.

Write methods that return a value return the previous value when the target exposes one. Append targets and ordinary Runtime POJO writes return null. A null return is therefore not proof that a write was skipped.

### Updating multiple locations {#updating-multiple-locations}

```java
int changed = JsonPath.parse("$.friends[*].age")
        .compute(user, (parent, current) -> Nodes.toInt(current) + 1);
```

`compute()` accepts a callback with the matched parent and its current value. The result is written back to the final name or index; append targets pass null as the current value. Select multiple parents using wildcard, union, slice, descendant or filter selectors before the final name, index or append selector. The final selector cannot itself be a wildcard or filter. The return value is the number of writes, not a collection of old values. No intermediate containers are created.

For RFC 6902 operations across a patch document, see [Patching](/docs/patching).

## Syntax

SJF4J implements the principal JSONPath and JSON Pointer selection forms, together with documented extensions. This reference separates the standardized syntax from SJF4J-specific expressions and behavior.

### JSONPath

JSONPath is defined by [RFC 9535](https://www.rfc-editor.org/rfc/rfc9535.html). Expressions typically start at `$` and combine selectors to address one or many nodes.

#### Path Selectors

| Syntax | Meaning | Example |
| --- | --- | --- |
| `$` | Root node | `$` |
| `$.name` | Dot-name selector | `$.user.name` |
| `$['name']` | Bracket-name selector | `$['user']['name']` |
| `$["first name"]` | Quoted name with spaces or special characters | `$["first name"]` |
| `$[0]` | Array index (zero-based) | `$.users[0]` |
| `$[-1]` | Negative index, counting from the end | `$.users[-1]` |
| `$.*` or `$[*]` | Wildcard, selecting immediate children | `$.users[*].name` |
| `$..name` | Descendant name selector | `$..name` |
| `$..*` | Descendant wildcard | `$..*` |
| `$..[0]` | Descendant index selector | `$..[0]` |
| `$[0,2,4]` | Union of indexes | `$.users[0,2]` |
| `$['name','age']` | Union of names | `$.user['name','age']` |
| `$[1:4]` | Slice: start inclusive, end exclusive | `$.users[1:4]` |
| `$[:3]` | Slice from the beginning | `$.users[:3]` |
| `$[2:]` | Slice through the end | `$.users[2:]` |
| `$[::2]` | Slice with positive step | `$.users[::2]` |
| `$[::-1]` | Slice with negative step (reverse) | `$.users[::-1]` |
| `$[?expression]` | Filter selector | `$.users[?@.active == true]` |

Bracket unions can mix names, indexes, and slices, for example `$[1,'name',2:5]` when applied to a compatible container. Unions preserve selector order and may produce duplicate matches.

Slice syntax is `[start:end:step]`. Bounds are optional, negative bounds count from the end, and a step of zero is invalid. Slice bounds use the RFC's I-JSON integer range; individual array indexes are limited by the supported index representation.

Use quoted bracket selectors for property names that cannot be expressed unambiguously with dot notation, especially names containing dots, spaces, or brackets.

#### Filter Expressions

A filter selector `[?expression]` selects array elements or object members for which its expression holds.

| Syntax | Meaning | Example |
| --- | --- | --- |
| `@` | Current candidate node | `@.age` |
| `$` | Document root | `$.minimumAge` |
| `@.field` | Relative path | `@.profile.city` |
| `@.field` | Existence test in a Boolean context | `?@.email` |
| `==`, `!=` | Equality / inequality | `?@.status == 'active'` |
| `<`, `<=`, `>`, `>=` | Ordered comparisons | `?@.age >= 18` |
| `&&` | Logical AND | `?@.active == true && @.age >= 18` |
| `\|\|` | Logical OR | `?@.vip == true \|\| @.score >= 90` |
| `!` | Logical NOT | `?!@.email` |
| `( ... )` | Grouping | `?(@.age >= 18 \|\| @.vip == true) && @.active == true` |
| `null`, `true`, `false` | Literal values | `?@.enabled == true` |
| `'text'`, `"text"` | String literals | `?@.role == 'admin'` |
| `42`, `-2.5` | Numeric literals | `?@.price < 42` |
| `match(...)`, `search(...)` | Standard regular-expression functions | `?match(@.name, 'A.*')` |

The `?` appears inside the surrounding brackets; for example:

```java
JsonPath.parse("$.users[?@.age >= 18]");
JsonPath.parse("$.users[?(@.vip == true || @.age >= 18) && @.active == true]");
JsonPath.parse("$.users[?@.age >= $.minimumAge]");
JsonPath.parse("$.users[?match(@.name, 'A.*')]");
```

Logical precedence is `!`, then `&&`, then `||`. Parentheses make grouping explicit. Filter operands may include path references, literals, and function calls.

**Missing is not null.** A missing path is distinct from a path that exists and contains `null`. Existence checks test whether a node is present, even if its value is null. Direct comparisons require singular operands, unless a terminal function reduces a multi-match input to a scalar.

For example, the following queries distinguish presence, null and Boolean values:

```java
JsonArray users = JsonArray.of(
        JsonObject.of("active", true),
        JsonObject.of("active", false),
        JsonObject.of("active", null),
        new JsonObject());

JsonPath.parse("$[?@.active]").find(users, Object.class).size();          // 3
JsonPath.parse("$[?@.active == true]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?@.active == null]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?!@.active]").find(users, Object.class).size();         // 1
```

A Boolean property is not automatically tested for truth by a path expression. Compare it explicitly with true or false. The same existence rule applies to a readable declared POJO property whose value is null.

#### Standard Functions (RFC 9535)

| Function | Purpose | Example |
| --- | --- | --- |
| `length(value)` | Length of a string, array, or object | `length(@.name)` |
| `count(input)` | Size of the evaluated array-like input | `count(@.tags)` |
| `match(text, pattern)` | Whole-string regex match | `match(@.name, 'A.*')` |
| `search(text, pattern)` | Substring regex search | `search(@.name, 'Ann')` |
| `value(nodes)` | Return the evaluated input value in SJF4J | `value(@.age)` |

The standard function style above is used **inside filters**. SJF4J's functions receive evaluated values rather than RFC node-list objects. `count()` accepts an array-like value, and `value()` returns its input unchanged; these are not strictly RFC node-list semantics. `length()` uses Java string length (UTF-16 code units). `match()` and `search()` use Java `Pattern` semantics, **not strict [RFC 9485 I-Regexp](https://www.rfc-editor.org/rfc/rfc9485.html)**. `match()` requires a full-string match; `search()` finds a matching substring.

All regex operations are guarded by default. See [Regex Safety](#regex-safety).

SJF4J also supports terminal functions in dot notation, with runtime evaluation semantics described below.

#### SJF4J Extensions

The following are SJF4J conveniences or extensions, not portable RFC 9535 JSONPath syntax.

| Syntax | Meaning | Example |
| --- | --- | --- |
| `in`, `nin` | Membership / non-membership | `$.users[?@.role in ['admin','editor']]` |
| `=~` | Regex matching operator | `$.users[?@.name =~ /^A/i]` |
| `/pattern/flags` | Regex literal for `=~` | `/^test/i` |
| `[+]` | Append position for writes | `$.tags[+]` |
| `@` as a path root | Current-node path, especially in filter processing | `@.name` |
| Root omitted | Parse a relative-looking expression from root | `name` |
| `.function()` | Terminal function evaluation | `$.prices.sum()` |

The `=~` operator performs a Java regex substring search and compiles its regex literal when the path is parsed. Unlike `=~`, `match()` and `search()` also accept dynamically evaluated pattern arguments, such as `match(@.name, @.pattern)` or `search(@.name, $.pattern)`; dynamic pattern expressions are compiled when evaluated, while constant patterns are compiled once.

Regex literals accept `i` (case-insensitive), `m` (multiline), `s` (dotall), and `u` (Unicode case) flags. `g` is accepted but has no effect. `in` and `nin` accept array expressions, including array literals.

**Built-in terminal functions**

| Function | Input / behavior | Example |
| --- | --- | --- |
| `length()` | String length or object/array size | `$.name.length()` |
| `count()` | Size of an array-like result | `$.users.count()` |
| `match(pattern)` | Whole-string Java regex match | `$.name.match('A.*')` |
| `search(pattern)` | Substring Java regex search | `$.name.search('Ann')` |
| `value()` | Return the input value | `$.name.value()` |
| `sum()` | Sum numeric array elements | `$.prices.sum()` |
| `min()` | Minimum numeric array element | `$.prices.min()` |
| `max()` | Maximum numeric array element | `$.prices.max()` |
| `avg()` | Average of numeric array elements | `$.prices.avg()` |
| `stddev()` | Population standard deviation | `$.prices.stddev()` |
| `first()` | First array element | `$.users.first()` |
| `last()` | Last array element | `$.users.last()` |

Use `eval()` or `evalAs()` for terminal functions. A single-location prefix passes the selected value to the function. A multi-match prefix passes the list when it has multiple matches, the selected value when it has one match, and returns null without calling the function when it has no matches. To count all matched nodes reliably, use `find(root, Object.class).size()`; to count the elements of an array, use `$.users.count()`. Numeric aggregations skip null elements, use double arithmetic, and may reject incompatible elements. An empty array sums to zero; `min()`, `max()`, `avg()` and `stddev()` return null when no numeric values are available.

You can register a custom function with `FunctionRegistry`:

```java
FunctionRegistry.register(
        new FunctionRegistry.FunctionDescriptor(
                "twice",
                (target, args) -> ((Number) target).intValue() * 2
        )
);

Integer result = JsonPath.parse("$.age.twice()")
        .eval(user, Integer.class);
```

Registrations are global to the JVM. Function names must be unique; registering an existing name fails. The callback receives the selected target and additional arguments; treat the argument array as read-only. The same function can be used in a filter, for example `$.users[?twice(@.age) >= 36]`.

For method-parameter placeholders, see [Path parameters](#path-parameters).

### JSON Pointer

JSON Pointer is defined by [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901.html). It identifies **one location**, using slash-separated reference tokens rather than wildcard, filter, or slice selectors.

#### Pointer Tokens and Escaping

| Syntax | Meaning |
| --- | --- |
| `""` | Root document (empty pointer) |
| `/name` | Object member named `name` |
| `/users/0/name` | Nested member through array index `0` |
| `/` | Member with an empty string as its name |
| `/a~1b` | Member named `a/b` |
| `/m~0n` | Member named `m~n` |
| `/items/-` | Array append position in write operations |
| `/0` | Object member `"0"` or array index `0`, depending on parent type |

Escaping is defined token by token:

| Character in a member name | Pointer encoding |
| --- | --- |
| `~` | `~0` |
| `/` | `~1` |

For example, the member name `a~/b` is written `/a~0~1b`. Invalid `~` escape sequences are rejected.

```java
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String name = pointer.get(user, String.class);
pointer.put(user, "Alice");

JsonPointer.parse("/items/-").add(user, "new item");
```

A canonical nonnegative integer token (within the 32-bit index range, without leading zeros except `0`) selects an array index when the parent is array-like, but remains an object key when the parent is object-like. Tokens such as `/01` are member names, not array indexes. The terminal `-` token is an append position for writable arrays, not a readable array element; on an object it can name the member `"-"`. A nonterminal `-` is an ordinary member name.

`JsonPointer.parse("")` selects the root, while `JsonPointer.parse("/")` selects the empty-name member. Unlike `JsonPath.parse()`, `JsonPointer.parse()` does not trim leading or trailing whitespace, because whitespace can be part of a token.

RFC 6901 also defines a URI-fragment representation beginning with `#`. The `JsonPointer.parse()` API accepts the plain pointer representation (`""` or strings beginning with `/`), **not** the `#...` fragment form.

#### JSONPath and Pointer Interoperability

```java
JsonPath path = JsonPath.parse("/users/0/name");
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String expr = path.toExpr();             // $.users[0].name
String ptr = pointer.toExpr();           // /users/0/name
String converted = JsonPath.parse("$.users[0].name").toPointerExpr();
```

`JsonPath.parse()` recognizes slash-prefixed input as Pointer syntax. `JsonPath.toExpr()` produces JSONPath syntax; `JsonPointer.toExpr()` produces Pointer syntax. `toPointerExpr()` is limited to representable single-location paths. Wildcards, filters, unions, slices and descendants cannot be represented as a JSON Pointer. Remember that a numeric Pointer token can address an object key as well as an array index, whereas an ordinary JSONPath index selector addresses an array; converting syntax does not establish equivalence across every model.

## Regex Safety {#regex-safety}

JSONPath's `=~`, `match()` and `search()` use `RegexEngine.DEFAULT`, with `RegexGuard.DEFAULT` enabled. Security rejections throw `RegexRejectedException`. For invalid or unsupported patterns, `=~` throws `RegexCompileException`, while `match()` and `search()` return `false`.

For Runtime paths, constant patterns are compiled once during parsing. Dynamic patterns are checked and compiled during evaluation.

A custom engine can be selected for a Runtime path:

```java
RegexEngine engine = RegexEngine.JDK_ENGINE; // Unguarded; trusted patterns only
JsonPath path = JsonPath.parse("$.users[?@.name =~ /^A/i]", engine);
```

See [Regex Safety](./validating#regex-safety) for guard rules and limitations, and [Custom Regex Engines](./validating#custom-regex-engines) for the RE2/J example.

## NodeStream

`NodeStream` combines navigation over OBNT values with Java Stream-style processing. Path-based operations can read one value per item or flatten multiple matches.

```java
List<String> names = NodeStream.of(user)
        .findByPath("$.friends[*].name", String.class)
        .filter(name -> name.length() > 3)
        .distinct()
        .toList();
```

| Method | Behavior |
| --- | --- |
| `getByPath()` / `asByPath()` | Map each input to a single path value |
| `findByPath()` / `findAsByPath()` | Flatten all matching nodes per input |
| `evalByPath()` / `evalAsByPath()` | Evaluate each input and flatten list results |
| `filter()`, `map()`, `distinct()`, `sorted()` | Standard stream-style transformations |
| `toList()`, `count()`, `collect()` | Terminal operations |

Each `NodeStream` wraps a single-use Java stream. Its terminal operation consumes the stream. `NodeStream.of(list)` streams the elements of a List, while `NodeStream.of((Object) list)` treats the entire List as one root. Single-location operations preserve one result per input (including null for missing paths); `findByPath()` flattens matches and preserves present-null values. `evalByPath()` flattens List results and skips null evaluation results.

## Compiled Navigation

For paths known at build time, `@CompiledNavigator` generates specialized Java implementations. Direct property accesses and supported traversals can avoid repeated expression interpretation.

Define an interface over your model. Here, `User` has a `name`, `List<Friend> friends`, `Settings settings`, and `Map<String, String> labels`; `Friend` has a `name` and `age`, and `Settings` has a writable `theme`.

```java
@CompiledNavigator
interface UserNavigator {

    @GetByPath("$.name")
    String name(User user);

    @GetByPath("$.friends[{index}].name")
    String friendName(User user, int index);

    @GetByPath("$.labels[{key}]")
    String label(User user, String key);

    @PutByPath("$.friends[{index}].name")
    void renameFriend(User user, int index, String value);

    @FindByPath("$.friends[*].name")
    List<String> friendNames(User user);

    @FindByPath("$.friends[?@.age >= 18].name")
    List<String> adultNames(User user);

    @EnsurePutByPath("$.settings.theme")
    void setTheme(User user, String value);
}
```

Create and reuse the generated implementation:

```java
UserNavigator nav = CompiledInstances.create(UserNavigator.class);

String name = nav.name(user);
String friend = nav.friendName(user, 0);
List<String> adults = nav.adultNames(user);

nav.renameFriend(user, 0, "Alice");
nav.setTheme(user, "dark");
```

### Supported Operations

| Annotation | Behavior |
| --- | --- |
| `@GetByPath` | Single-target read |
| `@FindByPath` | Multi-target query returning `List<T>` |
| `@PutByPath` | Write when parent exists |
| `@PutIfParentPresentByPath` | Skip writes when parent is missing |
| `@EnsurePutByPath` | Create missing intermediate containers and write |
| `@EnsurePutIfAbsentByPath` | Create parents as needed and write only when target is missing or null |

### Path parameters {#path-parameters}

The root object is the first method parameter. In a single-location get or write method, path placeholders refer to method parameters by name, such as `{index}` or `{key}` in the example above. Use an int parameter for an array index and a String parameter for an object key. Write methods take the new value as the final parameter. Every path parameter must match a method parameter, and extra unused parameters are rejected.

The path itself is fixed at compilation. `@FindByPath` takes only the root object and does not support path placeholders. Placeholders are not general-purpose Runtime JSONPath variables.

### Reads and writes {#compiled-reads-and-writes}

`@GetByPath` and write annotations require non-root single-location paths. `@FindByPath` supports wildcard, slice, union, descendant and filter selection, including supported nested combinations. Generated getters return null for missing paths with reference return types; primitive return types cannot represent a missing value.

Write methods may return void. A value-returning write returns the previous value when available; append writes return null. `@PutIfParentPresentByPath` skips missing parents, and `@EnsurePutIfAbsentByPath` returns the existing non-null value when it skips a write. Use reference or void return types for operations that may return null. Ensure operations cannot create the root object or extend a fixed-size Java array. See [Mutating](#mutating) for the shared path update rules.

### Compilation and Fallback

For node navigation, Compiled execution **does not delegate the entire path to the runtime evaluator**. Supported property, index, wildcard, slice, union, and recursive-descendant traversals are generated as Java code.

For node navigation, the default is `fallback = false`. Setting `@CompiledNavigator(fallback = true)` permits unsupported `@FindByPath` filter predicates to use Runtime evaluation while the surrounding traversal remains generated. This is not a whole-path fallback. Unsupported path operations and invalid declarations still fail at compilation. Serialized-input fallback has a different, local-materialization contract; see [Streaming Navigation](#streaming-navigation).

Declare custom ValueCodec, ExternalNode and RegexEngine fields on the interface. For example, select RE2/J for path regex matching:

```java
@CompiledNavigator
public interface UserNavigator {
    RegexEngine ENGINE = new Re2jRegexEngine();

    @FindByPath("$.users[?@.name =~ /^A/i]")
    List<Object> findUsers(Object root);
}
```

See [Compiled APIs](/docs/compiled#extension-scope) for extension scope and fallback rules, and [Installation](/docs/installation) for annotation processing setup.

## Streaming Navigation {#streaming-navigation}

Streaming Navigation executes compiled paths directly against serialized JSON or YAML input. It skips unselected subtrees and binds only selected values, avoiding construction of a complete document tree. It uses the same `@CompiledNavigator` annotation as Compiled Navigation, but follows a separate streaming execution path.

### Input types and basic usage

The first method parameter determines whether the operation navigates serialized input. String and byte-array inputs require `@Input` to distinguish them from ordinary Java values. Reader and InputStream inputs select streaming navigation automatically; `@Input` is also accepted explicitly.

| Input type | `@Input` |
| --- | --- |
| `String` | Required |
| `byte[]` | Required |
| `Reader` | Optional |
| `InputStream` | Optional |

```java
@CompiledNavigator(backend = Backend.JACKSON2)
interface UserInputNavigator {

    @GetByPath("$.users[2].name")
    String name(@Input String json);

    @GetByPath("$.users[2]")
    User user(Reader reader);

    @FindByPath("$.users[*].name")
    List<String> names(@Input byte[] json);
}
```

The format defaults to JSON and the backend defaults to AUTO. Configure them on `@CompiledNavigator`; the backend is resolved together with the selected format. JSON and YAML are supported, with YAML using the SnakeYAML event parser. These settings apply to serialized-input methods, not node navigation.

### Streaming selectors

Streaming Get and Find support selectors that can be evaluated directly from the input:

| Operation | Direct streaming support |
| --- | --- |
| Get | Name, nonnegative index, String/int path parameters, and non-root JSON Pointer |
| Find | Name, nonnegative index, wildcard, forward slice, and single-target JSON Pointer |

Find selectors can be composed in encounter order. Forward slice bounds must be nonnegative and the step positive. A root Find (`---
title: "Navigating"
description: "Query and update Java objects with JSONPath, JSON Pointer, NodeStream, and compile-time generated navigation."
---

# Navigating

SJF4J brings **JSONPath (RFC 9535)** and **JSON Pointer (RFC 6901)** navigation to Java objects and serialized input. Runtime and Compiled Navigation operate on supported OBNT models; Streaming Navigation applies paths directly to serialized JSON or YAML without first building a complete document tree.

Choose Runtime Navigation for dynamic expressions, Compiled Navigation for build-time-known paths over Java objects and OBNT nodes, or Streaming Navigation for direct navigation of serialized input. Compiled and Streaming Navigation share the `@CompiledNavigator` declaration, but use different execution models.

## Runtime Navigation

Parse a path once and reuse it across different object representations:

```java
JsonPath path = JsonPath.parse("$.address.city");

String city1 = path.get(user, String.class);
String city2 = path.get(map, String.class);
String city3 = path.get(jsonObject, String.class);
```

`JsonPath.parse()` accepts JSONPath expressions and slash-prefixed JSON Pointers. Use `JsonPointer.parse()` for exact Pointer syntax without trimming whitespace. Parse stable expressions once and reuse the resulting path across root objects.

## Querying

### Get, Find, and Eval

| API | Purpose | Result |
| --- | --- | --- |
| `getNode(root)` | Read a single location without conversion | Node value or `null` |
| `get(root, Type.class)` | Read one value with strict conversion | Typed value or `null` |
| `getAs(root, Type.class)` | Read one value with lenient conversion | Converted value |
| `find(root, Type.class)` | Collect matching locations with strict conversion | `List<T>` |
| `findAs(root, Type.class)` | Collect matches with lenient conversion | `List<T>` |
| `eval(root, Type.class)` / `evalAs(root, Type.class)` | Evaluate and convert a value or function result | Typed result |
| `contains(root)` | Check whether a location exists, even if its value is `null` | `boolean` |
| `hasNonNull(root)` | Check for an existing non-null value | `boolean` |

```java
String name = JsonPath.parse("$.name").get(user, String.class);

List<String> names = JsonPath.parse("$.friends[*].name")
        .find(user, String.class);

List<String> adults = JsonPath.parse("$.friends[?@.age >= 18].name")
        .find(user, String.class);

Integer count = JsonPath.parse("$.friends.count()")
        .eval(user, Integer.class);
```

Single-location getters and presence checks address one location. Use `find()` or `findAs()` for wildcard, union, slice, descendant and filter selections, and `eval()` or `evalAs()` for terminal functions. A single-location path can also be used with `find()`.

### Typed access {#typed-access}

`get()`, `find()` and `eval()` use strict SJF4J conversion; their `As` variants allow lenient conversion. Dedicated scalar getters support common types. For example, when a document stores a numeric field as a string:

```java
JsonObject doc = JsonObject.of("age", "18");
JsonPath age = JsonPath.parse("$.age");

String text = age.getString(doc);    // "18"
Integer number = age.getAsInt(doc);  // 18
// age.getInt(doc) rejects the string value
```

Use `getList(root, Element.class)` or `getMap(root, Value.class)` when one location contains a collection. Lenient conversion is not an error-suppression policy: incompatible conversions may still fail. See [Modeling](/docs/modeling) for shared conversion semantics.

### Missing values and result shape {#missing-values-and-result-shape}

```java
JsonObject doc = JsonObject.of("name", null);
JsonPath name = JsonPath.parse("$.name");
JsonPath age = JsonPath.parse("$.age");

name.getNode(doc);             // null
name.contains(doc);            // true
name.hasNonNull(doc);          // false
age.contains(doc);             // false
age.getInt(doc, 0);             // 0
name.find(doc, Object.class);  // [null]
age.find(doc, Object.class);   // []
```

Single-location getters return Java null for both missing and explicitly null locations. `contains()` distinguishes them. Default-value getters use the default for either case, not for incompatible types. `find()` preserves present-null matches and omits missing locations, always returning a list.

`eval()` converts the evaluated result to the requested type. Non-function multi-match queries produce a list before conversion; a one-element list can be unwrapped for a non-collection, non-array target. Use `find()` when match cardinality must be preserved even for one match. Terminal functions have their own result semantics (see [SJF4J Extensions](#sjf4j-extensions)).

Runtime navigation traverses [Optional](/docs/modeling#optional) contents directly. Raw reads preserve the wrapper; typed and defaulted reads follow its JSON meaning.

## Mutating

All path writes mutate the existing root graph. They do not replace the root reference.

| Method | Behavior |
| --- | --- |
| `put()` | Write when the final parent exists; otherwise fail |
| `putIfParentPresent()` | Skip the write when the final parent is missing or null |
| `ensurePut()` | Create missing intermediate containers and write |
| `ensurePutIfAbsent()` | Create as needed; write only when the target is missing or null |
| `compute()` | Compute a value for each matched parent |
| `add()` | Upsert an object member or insert an array element |
| `replace()` | Replace an existing target only |
| `removeIfPresent()` | Remove a removable member or element |

### Creating missing containers {#creating-missing-containers}

```java
JsonObject doc = new JsonObject();

JsonPath.parse("$.settings.theme").ensurePut(doc, "dark");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "en");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "zh");
// language remains "en"

JsonPath.parse("$.tags[+]").ensurePut(doc, "java");
JsonPath.parse("$.tags[+]").put(doc, "json");
// tags: ["java", "json"]
```

`put()` does not create parents; `ensurePut()` does. A missing or null intermediate value may be created based on the declared Java type and the next selector. Ordinary POJO properties must be writable and concrete intermediate types must be constructible. A root object must already exist. A fixed-size Java array cannot be extended.

`ensurePutIfAbsent()` treats missing and null as absent. It returns the existing non-null value when no write occurs. Append selectors always append.

`ensurePut()` can also initialize a missing container inside an Optional, provided the owning property is writable and the content type is constructible.

### Replacing, inserting and removing {#replacing-inserting-and-removing}

```java
JsonArray tags = JsonArray.of("java", "json");

JsonPath.parse("$[0]").put(tags, "jvm");
// ["jvm", "json"]

JsonPath.parse("$[0]").add(tags, "data");
// ["data", "jvm", "json"]

JsonPath.parse("$[-1]").removeIfPresent(tags);
// ["data", "jvm"]
```

For list-like targets, `put()` replaces an existing element or appends at index equal to size. `add()` inserts and shifts subsequent elements; sparse indexes are not supported. `replace()` requires an existing location, including a location containing null. `removeIfPresent()` skips missing parents and removable missing object members; out-of-range array indexes may still fail.

Declared POJO properties cannot be removed; setting a nullable property to null is a write, not a removal. Java arrays allow in-range replacement, not insertion or removal. Set-like containers do not support positional insertion or removal. See [Modeling](/docs/modeling) for model mutation rules.

Write methods that return a value return the previous value when the target exposes one. Append targets and ordinary Runtime POJO writes return null. A null return is therefore not proof that a write was skipped.

### Updating multiple locations {#updating-multiple-locations}

```java
int changed = JsonPath.parse("$.friends[*].age")
        .compute(user, (parent, current) -> Nodes.toInt(current) + 1);
```

`compute()` accepts a callback with the matched parent and its current value. The result is written back to the final name or index; append targets pass null as the current value. Select multiple parents using wildcard, union, slice, descendant or filter selectors before the final name, index or append selector. The final selector cannot itself be a wildcard or filter. The return value is the number of writes, not a collection of old values. No intermediate containers are created.

For RFC 6902 operations across a patch document, see [Patching](/docs/patching).

## Syntax

SJF4J implements the principal JSONPath and JSON Pointer selection forms, together with documented extensions. This reference separates the standardized syntax from SJF4J-specific expressions and behavior.

### JSONPath

JSONPath is defined by [RFC 9535](https://www.rfc-editor.org/rfc/rfc9535.html). Expressions typically start at `$` and combine selectors to address one or many nodes.

#### Path Selectors

| Syntax | Meaning | Example |
| --- | --- | --- |
| `$` | Root node | `$` |
| `$.name` | Dot-name selector | `$.user.name` |
| `$['name']` | Bracket-name selector | `$['user']['name']` |
| `$["first name"]` | Quoted name with spaces or special characters | `$["first name"]` |
| `$[0]` | Array index (zero-based) | `$.users[0]` |
| `$[-1]` | Negative index, counting from the end | `$.users[-1]` |
| `$.*` or `$[*]` | Wildcard, selecting immediate children | `$.users[*].name` |
| `$..name` | Descendant name selector | `$..name` |
| `$..*` | Descendant wildcard | `$..*` |
| `$..[0]` | Descendant index selector | `$..[0]` |
| `$[0,2,4]` | Union of indexes | `$.users[0,2]` |
| `$['name','age']` | Union of names | `$.user['name','age']` |
| `$[1:4]` | Slice: start inclusive, end exclusive | `$.users[1:4]` |
| `$[:3]` | Slice from the beginning | `$.users[:3]` |
| `$[2:]` | Slice through the end | `$.users[2:]` |
| `$[::2]` | Slice with positive step | `$.users[::2]` |
| `$[::-1]` | Slice with negative step (reverse) | `$.users[::-1]` |
| `$[?expression]` | Filter selector | `$.users[?@.active == true]` |

Bracket unions can mix names, indexes, and slices, for example `$[1,'name',2:5]` when applied to a compatible container. Unions preserve selector order and may produce duplicate matches.

Slice syntax is `[start:end:step]`. Bounds are optional, negative bounds count from the end, and a step of zero is invalid. Slice bounds use the RFC's I-JSON integer range; individual array indexes are limited by the supported index representation.

Use quoted bracket selectors for property names that cannot be expressed unambiguously with dot notation, especially names containing dots, spaces, or brackets.

#### Filter Expressions

A filter selector `[?expression]` selects array elements or object members for which its expression holds.

| Syntax | Meaning | Example |
| --- | --- | --- |
| `@` | Current candidate node | `@.age` |
| `$` | Document root | `$.minimumAge` |
| `@.field` | Relative path | `@.profile.city` |
| `@.field` | Existence test in a Boolean context | `?@.email` |
| `==`, `!=` | Equality / inequality | `?@.status == 'active'` |
| `<`, `<=`, `>`, `>=` | Ordered comparisons | `?@.age >= 18` |
| `&&` | Logical AND | `?@.active == true && @.age >= 18` |
| `\|\|` | Logical OR | `?@.vip == true \|\| @.score >= 90` |
| `!` | Logical NOT | `?!@.email` |
| `( ... )` | Grouping | `?(@.age >= 18 \|\| @.vip == true) && @.active == true` |
| `null`, `true`, `false` | Literal values | `?@.enabled == true` |
| `'text'`, `"text"` | String literals | `?@.role == 'admin'` |
| `42`, `-2.5` | Numeric literals | `?@.price < 42` |
| `match(...)`, `search(...)` | Standard regular-expression functions | `?match(@.name, 'A.*')` |

The `?` appears inside the surrounding brackets; for example:

```java
JsonPath.parse("$.users[?@.age >= 18]");
JsonPath.parse("$.users[?(@.vip == true || @.age >= 18) && @.active == true]");
JsonPath.parse("$.users[?@.age >= $.minimumAge]");
JsonPath.parse("$.users[?match(@.name, 'A.*')]");
```

Logical precedence is `!`, then `&&`, then `||`. Parentheses make grouping explicit. Filter operands may include path references, literals, and function calls.

**Missing is not null.** A missing path is distinct from a path that exists and contains `null`. Existence checks test whether a node is present, even if its value is null. Direct comparisons require singular operands, unless a terminal function reduces a multi-match input to a scalar.

For example, the following queries distinguish presence, null and Boolean values:

```java
JsonArray users = JsonArray.of(
        JsonObject.of("active", true),
        JsonObject.of("active", false),
        JsonObject.of("active", null),
        new JsonObject());

JsonPath.parse("$[?@.active]").find(users, Object.class).size();          // 3
JsonPath.parse("$[?@.active == true]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?@.active == null]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?!@.active]").find(users, Object.class).size();         // 1
```

A Boolean property is not automatically tested for truth by a path expression. Compare it explicitly with true or false. The same existence rule applies to a readable declared POJO property whose value is null.

#### Standard Functions (RFC 9535)

| Function | Purpose | Example |
| --- | --- | --- |
| `length(value)` | Length of a string, array, or object | `length(@.name)` |
| `count(input)` | Size of the evaluated array-like input | `count(@.tags)` |
| `match(text, pattern)` | Whole-string regex match | `match(@.name, 'A.*')` |
| `search(text, pattern)` | Substring regex search | `search(@.name, 'Ann')` |
| `value(nodes)` | Return the evaluated input value in SJF4J | `value(@.age)` |

The standard function style above is used **inside filters**. SJF4J's functions receive evaluated values rather than RFC node-list objects. `count()` accepts an array-like value, and `value()` returns its input unchanged; these are not strictly RFC node-list semantics. `length()` uses Java string length (UTF-16 code units). `match()` and `search()` use Java `Pattern` semantics, **not strict [RFC 9485 I-Regexp](https://www.rfc-editor.org/rfc/rfc9485.html)**. `match()` requires a full-string match; `search()` finds a matching substring.

All regex operations are guarded by default. See [Regex Safety](#regex-safety).

SJF4J also supports terminal functions in dot notation, with runtime evaluation semantics described below.

#### SJF4J Extensions

The following are SJF4J conveniences or extensions, not portable RFC 9535 JSONPath syntax.

| Syntax | Meaning | Example |
| --- | --- | --- |
| `in`, `nin` | Membership / non-membership | `$.users[?@.role in ['admin','editor']]` |
| `=~` | Regex matching operator | `$.users[?@.name =~ /^A/i]` |
| `/pattern/flags` | Regex literal for `=~` | `/^test/i` |
| `[+]` | Append position for writes | `$.tags[+]` |
| `@` as a path root | Current-node path, especially in filter processing | `@.name` |
| Root omitted | Parse a relative-looking expression from root | `name` |
| `.function()` | Terminal function evaluation | `$.prices.sum()` |

The `=~` operator performs a Java regex substring search and compiles its regex literal when the path is parsed. Unlike `=~`, `match()` and `search()` also accept dynamically evaluated pattern arguments, such as `match(@.name, @.pattern)` or `search(@.name, $.pattern)`; dynamic pattern expressions are compiled when evaluated, while constant patterns are compiled once.

Regex literals accept `i` (case-insensitive), `m` (multiline), `s` (dotall), and `u` (Unicode case) flags. `g` is accepted but has no effect. `in` and `nin` accept array expressions, including array literals.

**Built-in terminal functions**

| Function | Input / behavior | Example |
| --- | --- | --- |
| `length()` | String length or object/array size | `$.name.length()` |
| `count()` | Size of an array-like result | `$.users.count()` |
| `match(pattern)` | Whole-string Java regex match | `$.name.match('A.*')` |
| `search(pattern)` | Substring Java regex search | `$.name.search('Ann')` |
| `value()` | Return the input value | `$.name.value()` |
| `sum()` | Sum numeric array elements | `$.prices.sum()` |
| `min()` | Minimum numeric array element | `$.prices.min()` |
| `max()` | Maximum numeric array element | `$.prices.max()` |
| `avg()` | Average of numeric array elements | `$.prices.avg()` |
| `stddev()` | Population standard deviation | `$.prices.stddev()` |
| `first()` | First array element | `$.users.first()` |
| `last()` | Last array element | `$.users.last()` |

Use `eval()` or `evalAs()` for terminal functions. A single-location prefix passes the selected value to the function. A multi-match prefix passes the list when it has multiple matches, the selected value when it has one match, and returns null without calling the function when it has no matches. To count all matched nodes reliably, use `find(root, Object.class).size()`; to count the elements of an array, use `$.users.count()`. Numeric aggregations skip null elements, use double arithmetic, and may reject incompatible elements. An empty array sums to zero; `min()`, `max()`, `avg()` and `stddev()` return null when no numeric values are available.

You can register a custom function with `FunctionRegistry`:

```java
FunctionRegistry.register(
        new FunctionRegistry.FunctionDescriptor(
                "twice",
                (target, args) -> ((Number) target).intValue() * 2
        )
);

Integer result = JsonPath.parse("$.age.twice()")
        .eval(user, Integer.class);
```

Registrations are global to the JVM. Function names must be unique; registering an existing name fails. The callback receives the selected target and additional arguments; treat the argument array as read-only. The same function can be used in a filter, for example `$.users[?twice(@.age) >= 36]`.

For method-parameter placeholders, see [Path parameters](#path-parameters).

### JSON Pointer

JSON Pointer is defined by [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901.html). It identifies **one location**, using slash-separated reference tokens rather than wildcard, filter, or slice selectors.

#### Pointer Tokens and Escaping

| Syntax | Meaning |
| --- | --- |
| `""` | Root document (empty pointer) |
| `/name` | Object member named `name` |
| `/users/0/name` | Nested member through array index `0` |
| `/` | Member with an empty string as its name |
| `/a~1b` | Member named `a/b` |
| `/m~0n` | Member named `m~n` |
| `/items/-` | Array append position in write operations |
| `/0` | Object member `"0"` or array index `0`, depending on parent type |

Escaping is defined token by token:

| Character in a member name | Pointer encoding |
| --- | --- |
| `~` | `~0` |
| `/` | `~1` |

For example, the member name `a~/b` is written `/a~0~1b`. Invalid `~` escape sequences are rejected.

```java
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String name = pointer.get(user, String.class);
pointer.put(user, "Alice");

JsonPointer.parse("/items/-").add(user, "new item");
```

A canonical nonnegative integer token (within the 32-bit index range, without leading zeros except `0`) selects an array index when the parent is array-like, but remains an object key when the parent is object-like. Tokens such as `/01` are member names, not array indexes. The terminal `-` token is an append position for writable arrays, not a readable array element; on an object it can name the member `"-"`. A nonterminal `-` is an ordinary member name.

`JsonPointer.parse("")` selects the root, while `JsonPointer.parse("/")` selects the empty-name member. Unlike `JsonPath.parse()`, `JsonPointer.parse()` does not trim leading or trailing whitespace, because whitespace can be part of a token.

RFC 6901 also defines a URI-fragment representation beginning with `#`. The `JsonPointer.parse()` API accepts the plain pointer representation (`""` or strings beginning with `/`), **not** the `#...` fragment form.

#### JSONPath and Pointer Interoperability

```java
JsonPath path = JsonPath.parse("/users/0/name");
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String expr = path.toExpr();             // $.users[0].name
String ptr = pointer.toExpr();           // /users/0/name
String converted = JsonPath.parse("$.users[0].name").toPointerExpr();
```

`JsonPath.parse()` recognizes slash-prefixed input as Pointer syntax. `JsonPath.toExpr()` produces JSONPath syntax; `JsonPointer.toExpr()` produces Pointer syntax. `toPointerExpr()` is limited to representable single-location paths. Wildcards, filters, unions, slices and descendants cannot be represented as a JSON Pointer. Remember that a numeric Pointer token can address an object key as well as an array index, whereas an ordinary JSONPath index selector addresses an array; converting syntax does not establish equivalence across every model.

## Regex Safety {#regex-safety}

JSONPath's `=~`, `match()` and `search()` use `RegexEngine.DEFAULT`, with `RegexGuard.DEFAULT` enabled. Security rejections throw `RegexRejectedException`. For invalid or unsupported patterns, `=~` throws `RegexCompileException`, while `match()` and `search()` return `false`.

For Runtime paths, constant patterns are compiled once during parsing. Dynamic patterns are checked and compiled during evaluation.

A custom engine can be selected for a Runtime path:

```java
RegexEngine engine = RegexEngine.JDK_ENGINE; // Unguarded; trusted patterns only
JsonPath path = JsonPath.parse("$.users[?@.name =~ /^A/i]", engine);
```

See [Regex Safety](./validating#regex-safety) for guard rules and limitations, and [Custom Regex Engines](./validating#custom-regex-engines) for the RE2/J example.

## NodeStream

`NodeStream` combines navigation over OBNT values with Java Stream-style processing. Path-based operations can read one value per item or flatten multiple matches.

```java
List<String> names = NodeStream.of(user)
        .findByPath("$.friends[*].name", String.class)
        .filter(name -> name.length() > 3)
        .distinct()
        .toList();
```

| Method | Behavior |
| --- | --- |
| `getByPath()` / `asByPath()` | Map each input to a single path value |
| `findByPath()` / `findAsByPath()` | Flatten all matching nodes per input |
| `evalByPath()` / `evalAsByPath()` | Evaluate each input and flatten list results |
| `filter()`, `map()`, `distinct()`, `sorted()` | Standard stream-style transformations |
| `toList()`, `count()`, `collect()` | Terminal operations |

Each `NodeStream` wraps a single-use Java stream. Its terminal operation consumes the stream. `NodeStream.of(list)` streams the elements of a List, while `NodeStream.of((Object) list)` treats the entire List as one root. Single-location operations preserve one result per input (including null for missing paths); `findByPath()` flattens matches and preserves present-null values. `evalByPath()` flattens List results and skips null evaluation results.

## Compiled Navigation

For paths known at build time, `@CompiledNavigator` generates specialized Java implementations. Direct property accesses and supported traversals can avoid repeated expression interpretation.

Define an interface over your model. Here, `User` has a `name`, `List<Friend> friends`, `Settings settings`, and `Map<String, String> labels`; `Friend` has a `name` and `age`, and `Settings` has a writable `theme`.

```java
@CompiledNavigator
interface UserNavigator {

    @GetByPath("$.name")
    String name(User user);

    @GetByPath("$.friends[{index}].name")
    String friendName(User user, int index);

    @GetByPath("$.labels[{key}]")
    String label(User user, String key);

    @PutByPath("$.friends[{index}].name")
    void renameFriend(User user, int index, String value);

    @FindByPath("$.friends[*].name")
    List<String> friendNames(User user);

    @FindByPath("$.friends[?@.age >= 18].name")
    List<String> adultNames(User user);

    @EnsurePutByPath("$.settings.theme")
    void setTheme(User user, String value);
}
```

Create and reuse the generated implementation:

```java
UserNavigator nav = CompiledInstances.create(UserNavigator.class);

String name = nav.name(user);
String friend = nav.friendName(user, 0);
List<String> adults = nav.adultNames(user);

nav.renameFriend(user, 0, "Alice");
nav.setTheme(user, "dark");
```

### Supported Operations

| Annotation | Behavior |
| --- | --- |
| `@GetByPath` | Single-target read |
| `@FindByPath` | Multi-target query returning `List<T>` |
| `@PutByPath` | Write when parent exists |
| `@PutIfParentPresentByPath` | Skip writes when parent is missing |
| `@EnsurePutByPath` | Create missing intermediate containers and write |
| `@EnsurePutIfAbsentByPath` | Create parents as needed and write only when target is missing or null |

### Path parameters {#path-parameters}

The root object is the first method parameter. In a single-location get or write method, path placeholders refer to method parameters by name, such as `{index}` or `{key}` in the example above. Use an int parameter for an array index and a String parameter for an object key. Write methods take the new value as the final parameter. Every path parameter must match a method parameter, and extra unused parameters are rejected.

The path itself is fixed at compilation. `@FindByPath` takes only the root object and does not support path placeholders. Placeholders are not general-purpose Runtime JSONPath variables.

### Reads and writes {#compiled-reads-and-writes}

`@GetByPath` and write annotations require non-root single-location paths. `@FindByPath` supports wildcard, slice, union, descendant and filter selection, including supported nested combinations. Generated getters return null for missing paths with reference return types; primitive return types cannot represent a missing value.

Write methods may return void. A value-returning write returns the previous value when available; append writes return null. `@PutIfParentPresentByPath` skips missing parents, and `@EnsurePutIfAbsentByPath` returns the existing non-null value when it skips a write. Use reference or void return types for operations that may return null. Ensure operations cannot create the root object or extend a fixed-size Java array. See [Mutating](#mutating) for the shared path update rules.

### Compilation and Fallback

For node navigation, Compiled execution **does not delegate the entire path to the runtime evaluator**. Supported property, index, wildcard, slice, union, and recursive-descendant traversals are generated as Java code.

For node navigation, the default is `fallback = false`. Setting `@CompiledNavigator(fallback = true)` permits unsupported `@FindByPath` filter predicates to use Runtime evaluation while the surrounding traversal remains generated. This is not a whole-path fallback. Unsupported path operations and invalid declarations still fail at compilation. Serialized-input fallback has a different, local-materialization contract; see [Streaming Navigation](#streaming-navigation).

Declare custom ValueCodec, ExternalNode and RegexEngine fields on the interface. For example, select RE2/J for path regex matching:

```java
@CompiledNavigator
public interface UserNavigator {
    RegexEngine ENGINE = new Re2jRegexEngine();

    @FindByPath("$.users[?@.name =~ /^A/i]")
    List<Object> findUsers(Object root);
}
```

See [Compiled APIs](/docs/compiled#extension-scope) for extension scope and fallback rules, and [Installation](/docs/installation) for annotation processing setup.
) returns the root as one match. Find returns `List<T>`; selected values are bound to the declared result type using the shared compiled type-binding support.

### Early termination and complete scanning

By default, `fullScan = false`. Streaming navigation stops when the requested result is decided, rather than consuming the entire document. Unselected subtrees are skipped, not materialized.

Set `fullScan = true` when the complete document must be consumed:

```java
@CompiledNavigator(
    backend = Backend.JACKSON2,
    fullScan = true
)
interface CompleteInputNavigator {
    @GetByPath("$.users[2].name")
    String name(@Input String json);
}
```

Full scanning consumes the document and checks its termination. The default early mode does not guarantee that an unconsumed suffix is valid. Both modes may read ahead from caller-owned inputs, so the input position after a call is not a reliable resume boundary. The parser is closed after the operation, but the caller retains ownership of the supplied Reader or InputStream.

### Fallback and local materialization

Not every selector can be evaluated directly by a streaming parser. By default, unsupported selectors fail during compilation. Set `fallback = true` to allow the compiler to materialize the required subtree and continue with the existing compiled node-navigation implementation:

```java
@CompiledNavigator(
    backend = Backend.JACKSON2,
    fallback = true
)
interface FlexibleInputNavigator {
    @FindByPath("$.users[?@.age >= 18].name")
    List<String> adultNames(@Input String json);
}
```

| Operation | Selectors requiring fallback |
| --- | --- |
| Get | Negative index |
| Find | Descendant, union, filter, negative index, and slices other than forward slices |

Fallback is local: outer streaming selectors can continue to skip unrelated input. A filter that references the document root may require materializing the root document to preserve its evaluation context. Streaming fallback uses compiled node navigation; it does not switch to runtime path interpretation or Runtime filter evaluation. Dynamic negative index parameters also require fallback; without it, a negative runtime index fails.

Streaming navigation supports read operations only. Writes and Find dynamic selectors are compile-time errors, including when fallback is enabled.

See [Benchmarks](/docs/benchmarks) for streaming navigation measurements and comparisons.

## Performance

SJF4J provides runtime JSONPath navigation and compile-time generated alternatives. Their performance depends on the path, object representation, and workload; compiled navigation can reduce overhead substantially for statically typed POJO access.

See [Benchmarks](/docs/benchmarks) for measured comparisons with Jayway JsonPath and the test methodology.

**API Reference (latest release):** [JsonPath](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/path/JsonPath.html) · [JsonPointer](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/path/JsonPointer.html) · [@CompiledNavigator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/path/CompiledNavigator.html) · [NodeStream](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/node/NodeStream.html)
