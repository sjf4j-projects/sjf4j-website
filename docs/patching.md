---
title: "Patching"
description: "Apply path-based JSON Patch, JSON Merge Patch, and indexed deep merge directly to Java objects."
---

# Patching

SJF4J applies patches directly to Java object graphs without serializing them. Choose the mechanism according to the update you need:

| Mechanism | Best for | API |
| --- | --- | --- |
| [JSON Patch (RFC 6902)](https://www.rfc-editor.org/rfc/rfc6902) | Ordered, precise path-based updates and assertions | `JsonPatch` |
| [JSON Merge Patch (RFC 7396)](https://www.rfc-editor.org/rfc/rfc7396) | Partial object updates and member deletion | `Patches.mergePatch()` |
| Indexed Merge | Recursive updates and defaults for objects and arrays | `Patches.indexedMerge()` |

All three work with supported [OBNT models](/docs/modeling), subject to the target's mutation capabilities.

## JSON Patch (RFC 6902) {#json-patch-rfc-6902}

### Applying a patch {#applying-a-patch}

A JSON Patch document is an ordered array of operations. Parse the document with `JsonPatch.fromJson()` and apply it to a target:

```java
JsonObject user = JsonObject.of("name", "Bob", "age", 20);

JsonPatch patch = JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "/name", "value": "Alice"},
          {"op": "add", "path": "/city", "value": "Paris"},
          {"op": "remove", "path": "/age"}
        ]
        """);

Object result = patch.apply(user);
// {"name":"Alice","city":"Paris"}
```

Each operation sees the result of the previous one. Non-root updates mutate the addressed container; root operations can replace the document. Always capture the returned root. `JsonObject` and `JsonArray` also expose `target.apply(patch)` with the same behavior.

### Pointer paths

Both `path` and `from` use [JSON Pointer (RFC 6901)](https://www.rfc-editor.org/rfc/rfc6901), not JSONPath expressions.

| Pointer | Location |
| --- | --- |
| `""` | Entire document |
| `/profile/name` | Nested object member |
| `/items/0` | First array element |
| `/items/-` | Append position in an array |
| `/a~1b` | Object member named `a/b` |
| `/a~0b` | Object member named `a~b` |
| `/` | Object member with an empty name |

Array indexes are zero-based and do not allow negative numbers or leading zeros. Numeric tokens and `-` are literal member names when their parent is an object. For standard operations, an intermediate parent must already exist; paths do not create missing containers automatically. See [Navigating](/docs/navigating) for pointer syntax and access rules.

### Operations {#operations}

| Operation | Required fields | Behavior at a non-root path |
| --- | --- | --- |
| `add` | `path`, `value` | Add or replace an object member; insert into an array |
| `remove` | `path` | Remove an existing member or element |
| `replace` | `path`, `value` | Replace an existing member or element |
| `move` | `path`, `from` | Remove the source and add its value at the destination |
| `copy` | `path`, `from` | Deep-copy the source value and add it at the destination |
| `test` | `path`, `value` | Assert existence and structural equality |

Every operation also requires its `op` name. Supply `value` explicitly when required, including for JSON null. The SJF4J-specific operations `exist` and `ensurePut` are covered below.

#### Add, replace and remove {#add-replace-and-remove}

Object `add` is an upsert. Array `add` inserts a new element and shifts following elements; use `replace` to update an element without changing the length.

```java
JsonArray items = JsonArray.of("a", "b", "c");

JsonPatch.fromJson("""
        [
          {"op": "add", "path": "/1", "value": "x"},
          {"op": "replace", "path": "/2", "value": "y"},
          {"op": "remove", "path": "/0"},
          {"op": "add", "path": "/-", "value": "z"}
        ]
        """)
        .apply(items);
// ["x","y","c","z"]
```

Array insertion allows an index from zero through the current size, or the append token `-`. Replacement and removal require an existing index. Missing members, out-of-range indexes, and unsupported mutations fail. For fixed-size Java arrays, use in-range replacement only.

#### Move and copy {#move-and-copy}

```java
JsonObject source = JsonObject.of(
        "profile", JsonObject.of("name", "Alice"));

JsonPatch.fromJson("""
        [
          {"op": "copy", "from": "/profile", "path": "/backup"},
          {"op": "move", "from": "/profile", "path": "/current"}
        ]
        """)
        .apply(source);

source.getJsonObject("current").put("name", "Bob");
// backup.name is still "Alice"
```

`copy` uses deep-copy semantics for supported structures. `move` transfers the original value, without a deep copy. A move cannot place a value inside its own descendant; identical source and destination pointers are a no-op. For a move within one array, the destination index is evaluated after removing the source element.

```java
JsonArray items = JsonArray.of("a", "b", "c");
JsonPatch.fromJson(
        "[{\"op\":\"move\",\"from\":\"/0\",\"path\":\"/2\"}]")
        .apply(items);
// ["b","c","a"]
```

#### Test and explicit null {#test-and-explicit-null}

`test` is read-only and uses JSON structural equality, not Java reference identity. Object member order is irrelevant; array element order matters. Numerically equal values such as `1` and `1L` compare equal. An existing null member is not the same as a missing member.

```java
JsonObject state = JsonObject.of("version", 1, "note", null);

JsonPatch.fromJson("""
        [
          {"op": "test", "path": "/version", "value": 1},
          {"op": "test", "path": "/note", "value": null},
          {"op": "replace", "path": "/version", "value": 2}
        ]
        """)
        .apply(state);

// Fails: /missing does not exist, even though the expected value is null.
JsonPatch.fromJson("""
        [
          {"op": "test", "path": "/missing", "value": null}
        ]
        """)
        .apply(state);
```

Use `test` before dependent writes as a precondition. A failed test stops the patch; it does not provide synchronization or transactional isolation.

### SJF4J extensions

Use `exist` to assert presence without checking the value, and `ensurePut` to create missing or null intermediate containers and write the final value. These operation names are not part of RFC 6902.

```java
JsonObject settings = JsonObject.of("enabled", null);

JsonPatch.fromJson("""
        [
          {"op": "exist", "path": "/enabled"},
          {"op": "ensurePut", "path": "/server/host", "value": "localhost"}
        ]
        """)
        .apply(settings);
// {"enabled":null,"server":{"host":"localhost"}}
```

`ensurePut` uses put semantics: update an existing array element or append at its end, rather than insert. It does not create sparse arrays, overwrite incompatible non-null intermediate values, or bypass POJO construction and write restrictions. The root must be a suitable non-null container; use root `add` or `replace` to replace the document itself. For interoperable JSON Patch documents, use only the six standard operations.

### Root operations

The empty pointer `""` addresses the root. Capture the returned value because Java cannot replace the caller's variable by mutating its old object.

```java
Object root = JsonObject.of("old", true);

root = JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "", "value": {"name": "Alice"}},
          {"op": "add", "path": "/age", "value": 18}
        ]
        """)
        .apply(root);
// {"name":"Alice","age":18}

root = JsonPatch.fromJson("[{\"op\":\"remove\",\"path\":\"\"}]")
        .apply(root);
// null
```

| Root operation | Result |
| --- | --- |
| `add` / `replace` | Return the supplied value, including null |
| `remove` | Return Java null |
| `copy` | Return a deep copy of the selected source |
| `move` | Return the selected source, removing it from the old root when needed |
| `test` | Compare the entire root, including null |
| `exist` | Succeeds at the root, even for null |

A null root cannot be the target of non-root operations. Later operations in the same patch use the new root.

### Constructing a patch

Use `PatchOperation` when the patch is built in Java rather than parsed from JSON. The constructor arguments are operation name, destination pointer, value, and source pointer, in that order.

```java
JsonPatch patch = new JsonPatch();
patch.add(new PatchOperation(PatchOperation.STD_ADD,
        JsonPointer.parse("/name"), "Alice", null));
patch.add(new PatchOperation(PatchOperation.STD_COPY,
        JsonPointer.parse("/alias"), null, JsonPointer.parse("/name")));

JsonObject target = new JsonObject();
Object result = patch.apply(target);

String json = patch.toJson();
JsonPatch restored = JsonPatch.fromJson(json);
```

A single operation can also be applied directly. `getOp()`, `getPath()`, `getValue()`, and `getFrom()` expose its fields.

```java
PatchOperation change = new PatchOperation(
        PatchOperation.STD_REPLACE,
        JsonPointer.parse("/name"), "Bob", null);

Object result = change.apply(target);
```

Pass null for unused constructor arguments. `new JsonPatch(List<PatchOperation>)` uses the supplied list as its backing list; changes to that list remain visible to the patch. Operation values are retained by reference.

### Generating a patch {#generating-a-patch}

`JsonPatch.diff(source, target)` creates a patch that transforms one structure into another. It does not actively mutate either input.

```java
List<Integer> source = Arrays.asList(1, 2, 3);
List<Integer> target = Arrays.asList(1, 5, 3, 4);

JsonPatch patch = JsonPatch.diff(source, target);
Object result = patch.apply(new ArrayList<>(source));
// [1, 5, 3, 4]
```

The generated operations, shown without unused fields, are:

```json
[
  {"op":"replace","path":"/1","value":5},
  {"op":"add","path":"/-","value":4}
]
```

Objects are compared by member name and arrays by index. Array growth produces append operations; shrinkage produces removals from the end. The diff is not a minimal edit script and does not infer moves or element identities. Root transitions to and from null are supported. Use `Patches.diff(source, target)` when only the operation list is needed. Payloads can share references with the target graph; applying the patch requires a target model that supports every generated mutation.

## JSON Merge Patch (RFC 7396) {#json-merge-patch-rfc-7386}

### Partial object updates

Merge Patch uses the structure of the patch document instead of paths. Use it to update selected object members while preserving the others.

```java
JsonObject user = JsonObject.of(
        "name", "Bob",
        "profile", JsonObject.of("city", "Paris", "age", 18),
        "tags", JsonArray.of("a", "b"));

JsonObject changes = JsonObject.of(
        "name", null,
        "profile", JsonObject.of("age", 20),
        "tags", JsonArray.of("x"));

Object result = Patches.mergePatch(user, changes);
```

Result:

```json
{
  "profile": {"city": "Paris", "age": 20},
  "tags": ["x"]
}
```

| Patch member | Behavior |
| --- | --- |
| Missing | Leave the target member unchanged |
| Object | Recursively merge, creating an object if necessary |
| Array | Replace the entire member value |
| Scalar | Assign the supplied value |
| Null | Remove the member if it exists |

A null patch member cannot express an explicit null assignment. Use JSON Patch `replace` / `add` or Indexed Merge for that purpose. Removing a missing member is a no-op. Removing a declared POJO property is unsupported; it fails instead of assigning null.

### Root and shape changes

A non-object patch replaces the root as-is. When the patch is an object but the target is not, the merge starts with a new empty `JsonObject`. An object patch applied to an existing object mutates it in place.

```java
Object root = Patches.mergePatch(42, JsonObject.of("name", "Alice"));
// {"name":"Alice"}

root = Patches.mergePatch(root, JsonArray.of(1, 2));
// [1,2]

root = Patches.mergePatch(root, null);
// null
```

Replacement values, including arrays, are assigned by reference rather than copied. Always use the return value, even if most updates preserve the root.

## Indexed Merge {#indexed-merge}

### Merging objects and arrays

Indexed Merge is an SJF4J extension. Objects merge by member name and arrays by index. Matching container shapes are merged recursively; otherwise values are assigned according to the overwrite policy.

```java
JsonObject state = JsonObject.of(
        "items", JsonArray.of(10, 20, 30, 40),
        "config", JsonObject.of("a", 1));

JsonObject changes = JsonObject.of(
        "items", JsonArray.of(null, 25, null),
        "config", JsonObject.of("b", 2));

Patches.indexedMerge(state, changes, true, false);
```

Result:

```json
{
  "items": [10, 25],
  "config": {"a": 1, "b": 2}
}
```

The method returns void and cannot replace the root. A null root or patch, or roots that are not matching object/object or array/array shapes, cause no update. SJF4J containers expose the same operation as `state.indexedMerge(changes, true, false)`.

### Overwrite and defaults

| Parameter | Behavior |
| --- | --- |
| `overwrite = true` | Assign patch values over existing values |
| `overwrite = false` | Fill missing or null values; preserve existing non-null values |
| `deepCopy = true` | Deep-copy assigned composite values |
| `deepCopy = false` | Share assigned composite values by reference |

Both flags are explicit arguments; there is no implicit default. Matching containers recurse with either overwrite setting, so `false` can fill nested defaults without replacing an existing object.

```java
JsonObject config = JsonObject.of(
        "port", 8080,
        "host", null,
        "tls", JsonObject.of("enabled", true));

JsonObject defaults = JsonObject.of(
        "port", 80,
        "host", "localhost",
        "tls", JsonObject.of("enabled", false, "verify", true));

Patches.indexedMerge(config, defaults, false, true);
// {"port":8080,"host":"localhost","tls":{"enabled":true,"verify":true}}
```

When child shapes differ, assignment follows `overwrite`. Object null is a normal assigned value: with overwrite enabled it can clear a member's value without deleting the member.

### Array updates and truncation

Unlike Merge Patch, Indexed Merge updates existing indexes and can append consecutive new elements. An empty patch array is a no-op. Null elements are special only during array merging: non-final null skips an index; final null truncates the target to the preceding length.

For the original array `[10, 20, 30, 40]` and `overwrite = true`:

| Patch | Result | Meaning |
| --- | --- | --- |
| `[1]` | `[1,20,30,40]` | Replace index 0, keep the tail |
| `[null,25,35]` | `[10,25,35,40]` | Skip index 0 |
| `[null,25,null]` | `[10,25]` | Skip, update, truncate |
| `[null]` | `[]` | Clear |
| `[]` | `[10,20,30,40]` | No change |
| `[1,2,3,4,5]` | `[1,2,3,4,5]` | Replace and append |

Truncation is independent of the overwrite flag. Do not use a final null to represent a skipped last index. Indexed Merge does not create sparse arrays, and Java arrays cannot grow or shrink.

```java
JsonArray items = JsonArray.of(10, 20, 30);
Patches.indexedMerge(items, JsonArray.of(99, null), false, false);
// [10]
```

When a patch array is assigned into a non-array slot rather than merged into an existing array, its final null sentinel is removed before assignment. Other null elements are preserved in that assigned array.

```java
JsonObject config = JsonObject.of("items", "old");
JsonObject changes = JsonObject.of("items", JsonArray.of(1, null, 3, null));

Patches.indexedMerge(config, changes, true, false);
// {"items":[1,null,3]}
```

## Patching Java Models

Patching uses JSON-facing property names, including `@NodeProperty` names and the configured naming strategy. The target's actual Java representation controls which writes are possible.

```java
public class User {
    @NodeProperty("display_name")
    public String name;
    public int age;
    public List<String> tags = new ArrayList<>();
}

User user = new User();
user.name = "Bob";

JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "/display_name", "value": "Alice"},
          {"op": "add", "path": "/tags/-", "value": "admin"}
        ]
        """)
        .apply(user);

Patches.mergePatch(user, JsonObject.of("age", 30));
```

| Representation | Mutation rules |
| --- | --- |
| Mutable Map / JsonObject | Add, replace and remove members |
| Ordinary POJO | Write settable declared properties; no arbitrary new or removed properties |
| JOJO | Write settable declared properties and add/remove dynamic members; declared members cannot be removed |
| Mutable List / JsonArray | Replace, insert, append and remove elements as supported |
| Java array | Replace existing elements only |
| Set | Do not rely on positional insertion, replacement or removal |
| Record / immutable container | Cannot assume writable members; mutable descendants may still be updated |

Patch writes are structural node operations, not a general-purpose mapping or binding API. Use values compatible with the target Java property types. Use [Mapping](/docs/mapping) when conversion or construction of a different Java model is required.

Runtime patching can traverse through [Optional](/docs/modeling#optional) to access and update its contained objects or arrays, subject to their Java mutation constraints. JSON Patch `test` uses JSON semantics (an empty Optional equals null), while `copy` preserves source wrappers and nesting. Replacing a declared Optional property itself still requires a value compatible with its Java type; declared properties remain non-removable.

## Mutation and Copying

### Reference sharing

Patches modify the supplied target where possible. New composite values are generally assigned by reference; the patch document and the updated object may share mutable children.

```java
JsonObject payload = JsonObject.of("name", "Alice");
JsonPatch patch = new JsonPatch();
patch.add(new PatchOperation(PatchOperation.STD_ADD,
        JsonPointer.parse("/profile"), payload, null));

JsonObject user = new JsonObject();
patch.apply(user);

user.getJsonObject("profile").put("name", "Bob");
// payload.name is also "Bob"
```

| Operation | Copy behavior |
| --- | --- |
| JSON Patch `add` / `replace` / `ensurePut` | Share the supplied payload |
| JSON Patch `copy` | Deep-copy supported source structures |
| JSON Patch `move` | Transfer the source value |
| `diff()` | Retain payload references from the target |
| Merge Patch | Share replacement values |
| Indexed Merge | Copy assigned composite values if `deepCopy = true` |

When reusing a patch across multiple targets, do not assume its payloads are independent of earlier results. Deep-copy the payloads or patch as appropriate. Indexed Merge's `deepCopy` option does not clone the existing target graph.

### Errors and isolated updates

A failing JSON Patch operation throws `NodeException` and stops execution. JSON Patch handler errors include the operation and pointer, with the original exception as the cause. Parsing failures are binding errors. **Patches are not transactions**: earlier writes can remain when a later operation fails, including during a merge. Merge operations may propagate mutation errors from the underlying Java container. A failed move attempts to restore its source if destination insertion fails, but that is not a general rollback guarantee.

```java
JsonObject original = JsonObject.of("name", "Alice", "version", 1);
JsonPatch patch = JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "/name", "value": "Bob"},
          {"op": "test", "path": "/version", "value": 2}
        ]
        """);

try {
    patch.apply(original);
} catch (NodeException e) {
    System.out.println(e.getMessage());
}
// original.name is now "Bob"
```

To preserve the original graph on failure, apply the patch to an independent copy and publish the resulting root only after success. For example, use a JSON-oriented working copy and a freshly parsed patch document:

```java
JsonObject current = JsonObject.of("name", "Alice");
String patchJson = """
        [
          {"op": "replace", "path": "/name", "value": "Bob"}
        ]
        """;

Object working = Sjf4j.global().deepCopy(current);
Object updated = JsonPatch.fromJson(patchJson).apply(working);
// Publish updated only after apply() succeeds.
```

A copy-based update protects the original supported structure, not external side effects from getters or custom handlers. For application-level atomicity, coordinate publication and concurrent access separately.

## Custom Patch Operations {#advanced-usage}

Use `OperationRegistry.register(name, handler)` to extend JSON Patch with application-specific operations. An `OperationHandler` receives the target root and a `PatchOperation`, and returns void. For example, define an operation that appends text to an existing string member:

```java
OperationRegistry.register("appAppendText", (target, operation) -> {
    JsonPointer path = operation.getPath();
    if (path.length() == 1 || !path.contains(target)) {
        throw new NodeException("Expected an existing non-root path");
    }

    Object current = path.getNode(target);
    Object suffix = operation.getValue();
    if (!(current instanceof String) || !(suffix instanceof String)) {
        throw new NodeException("Expected string values");
    }

    path.replace(target, (String) current + (String) suffix);
});

JsonObject state = JsonObject.of("name", "Alice");
JsonPatch.fromJson("""
        [
          {"op": "appAppendText", "path": "/name", "value": " Smith"}
        ]
        """)
        .apply(state);
// {"name":"Alice Smith"}
```

Register custom operations during application startup. Registration is global and replaces any existing handler with the same name; choose distinct application names instead of overriding standard operations. Use `OperationRegistry.exists(name)` or `get(name)` to inspect the registry. Unknown operations fail when applied. Custom handlers can mutate the supplied root but cannot return a replacement root, and must handle or reject root paths explicitly. Standard root operations are handled by SJF4J itself. Custom operations are not interoperable with ordinary RFC 6902 implementations.

**API Reference (latest release):** [JsonPatch](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/JsonPatch.html) · [Patches](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/Patches.html) · [PatchOperation](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/PatchOperation.html) · [OperationRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/OperationRegistry.html)
