---
title: "Patching"
description: "Apply and generate JSON Patch, JSON Merge Patch, and indexed deep merge directly to Java object graphs."
---

# Patching

SJF4J applies structural updates directly to supported Java object graphs, without first serializing them into an intermediate JSON tree. Choose the patching model according to the update semantics you need:

| Mechanism | Standard | Semantics | API |
| --- | --- | --- | --- |
| [JSON Patch](https://www.rfc-editor.org/rfc/rfc6902) | RFC 6902 | Ordered operations addressed by JSON Pointer | `JsonPatch` |
| [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) | RFC 7396 | Recursive object updates; `null` removes a member | `Patches.merge()` |
| Indexed Merge | SJF4J extension | Recursive object and positional array updates | `Patches.mergeIndexed()` |

All three operate on supported [OBNT models](/docs/modeling). The target's Java representation determines which mutations are possible.

## JSON Patch (RFC 6902) {#json-patch-rfc-6902}

JSON Patch represents an update as an ordered array of operations. Each operation addresses a location with a [JSON Pointer](/docs/navigating#json-pointer), and later operations observe the changes made by earlier ones.

### Applying a patch {#applying-a-patch}

Parse a patch document and apply it to a Java object graph:

```java
JsonObject user = JsonObject.of(
        "name", "Bob",
        "age", 20);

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

Operations execute in document order. Non-root operations mutate the addressed target containers. Root operations can replace or remove the document, so always use the returned value. Removing the root returns Java `null`.

`JsonObject` and `JsonArray` also provide `apply(patch)` as a convenience method. If the root itself is a literal Java `null`, call `patch.apply((Object) null)` to select the root-applying overload.

### Operations {#operations}

| Operation | Required fields | Behavior |
| --- | --- | --- |
| `add` | `path`, `value` | Add or replace an object member; insert an array element |
| `remove` | `path` | Remove an existing member or array element |
| `replace` | `path`, `value` | Replace an existing member or array element |
| `move` | `from`, `path` | Remove the source and add its value at the destination |
| `copy` | `from`, `path` | Deep-copy the source value to the destination |
| `test` | `path`, `value` | Assert that the addressed value exists and is equal |
| `exist` | `path` | Assert that the path exists, including when its value is null |
| `ensurePut` | `path`, `value` | Create missing intermediate containers and write the value |

The first six operations are defined by RFC 6902. `exist` and `ensurePut` are SJF4J extensions; use only the six standard operations when interoperability with other JSON Patch implementations is required.

For arrays, `add` inserts and shifts following elements. Use `replace` to update an existing index without changing the array length. The append token `-` is supported by `add`.

`copy` uses deep-copy semantics for supported structures. `move` transfers the original value. A move cannot place a value inside its own descendant; a move within one array evaluates the destination after removing the source element.

### Pointer paths {#pointer-paths}

Both `path` and `from` use JSON Pointer (RFC 6901), not JSONPath expressions.

| Pointer | Location |
| --- | --- |
| `""` | The entire document |
| `/profile/name` | A nested object member |
| `/items/0` | The first array element |
| `/items/-` | The append position in an array |
| `/a~1b` | An object member named `a/b` |
| `/a~0b` | An object member named `a~b` |
| `/` | An object member with an empty name |

Array indexes are zero-based and do not allow negative numbers or leading zeros. Numeric tokens are literal member names when their parent is an object. See [Navigating](/docs/navigating) for the full Pointer syntax and access rules.

### SJF4J extensions {#sjf4j-extensions}

`exist` checks path presence without comparing a value. An existing member whose value is null satisfies the assertion.

`ensurePut` creates missing or null intermediate containers before writing the final value:

```java
JsonObject settings = JsonObject.of("enabled", null);

JsonPatch.fromJson("""
        [
          {"op": "exist", "path": "/enabled"},
          {"op": "ensurePut", "path": "/server/host", "value": "localhost"}
        ]
        """).apply(settings);

// {"enabled":null,"server":{"host":"localhost"}}
```

At an array location, `ensurePut` updates an existing element or appends at the end; it does not insert and shift elements. It does not create sparse arrays or overwrite incompatible non-null intermediate values. The root must be a suitable container for non-root writes.

### Validation {#validation}

`JsonPatch.fromJson()` parses and validates the document before returning it. It rejects malformed operations, unknown operation names, missing required fields, invalid pointers, and invalid operation structure. A required `value` may explicitly be JSON null; omitting the field is different.

Call `validate()` when a patch was created or bound through another route:

```java
JsonPatch patch = runtime.fromJson(json, JsonPatch.class);
patch.validate();
```

Validation checks operation structure without inspecting a target. It does not guarantee that a path exists, that the target is mutable, or that a payload is compatible with a Java property. Those conditions are checked during application.

### Copy Apply {#copy-apply}

Use `copyApply()` when the original target and patch payloads must remain isolated from built-in patch mutations:

```java
Object updated = patch.copyApply(user);

// user is unchanged
```

`copyApply()` deep-copies the target and each operation's relevant value before execution. It returns the resulting root, including root replacement or removal. Immutable values may be shared; the copy is not graph-identity preserving, and each operation receives its own copied payload. Custom handlers and codecs remain responsible for their own external side effects and copy contracts.

By contrast, `apply()` is an in-place operation where possible. Values supplied to `add`, `replace`, and `ensurePut` are retained by reference.

## Generating a patch {#generating-a-patch}

Use `Patches.diff(source, target)` to generate a `JsonPatch` that transforms one object graph into another. The default array strategy is `INDEXED`; choose `MYERS` explicitly when aligning equal array elements is useful.

```java
List<Integer> source = Arrays.asList(1, 2, 3);
List<Integer> target = Arrays.asList(1, 5, 3, 4);

// Default: indexed array comparison
JsonPatch indexed = Patches.diff(source, target);

// Explicit: bounded Myers array comparison
JsonPatch myers = Patches.diff(source, target, DiffStrategy.MYERS);

Object result = myers.apply(new ArrayList<>(source));
// [1, 5, 3, 4]
```

`DiffStrategy.INDEXED` compares corresponding array indexes, then appends or removes the tail. `DiffStrategy.MYERS` aligns semantically equal elements and recursively compares paired elements in unmatched runs before emitting insertions and removals.

Myers uses a bounded search. A single array comparison falls back to Indexed when it exceeds 65,536 total elements, edit distance 64, or 262,144 equality comparisons. Myers does not infer `move` or `copy`, and it does not promise a globally minimal patch.

Diff uses OBNT equality, including numeric equivalence, Optional values, and property-specific codecs. It does not actively write either input graph. However, operation payloads reference physical values from the target graph; the generated patch is not a detached snapshot. Use `copyApply()` when applying it must not share those payloads with the target.

Java arrays with different lengths are replaced as a whole. Sets are compared in encounter order but replaced as a whole rather than addressed by index. Applying a generated patch still requires a target representation that supports the emitted mutations and accepts the replacement values.

## JSON Merge Patch (RFC 7396) {#json-merge-patch-rfc-7386}

JSON Merge Patch describes changes using an object-shaped patch document rather than explicit paths. Use `Patches.merge()` for partial object updates:

```java
JsonObject user = JsonObject.of(
        "name", "Bob",
        "profile", JsonObject.of("city", "Paris", "age", 18),
        "tags", JsonArray.of("a", "b"));

JsonObject changes = JsonObject.of(
        "name", null,
        "profile", JsonObject.of("age", 20),
        "tags", JsonArray.of("x"));

Object result = Patches.merge(user, changes);
```

Result:

```json
{
  "profile": {"city": "Paris", "age": 20},
  "tags": ["x"]
}
```

| Patch value | Behavior |
| --- | --- |
| Member omitted | Leave the target member unchanged |
| Object | Recursively merge; create an object if necessary |
| Array | Replace the entire member value |
| Scalar | Assign the supplied value |
| Null | Remove the member if it exists |

A null patch member means removal, not assignment of an explicit null. Use JSON Patch `add` / `replace` or Indexed Merge when you need to assign null.

If the patch is not an object, it replaces the root and is returned as-is. If the patch is an object but the target is not, merging starts from a new `JsonObject`. An existing object target is updated in place. Always capture the return value.

Removal requires a removable object container such as `JsonObject`, `Map`, or a supported mutable backend tree. Declared POJO properties cannot be removed; attempting to remove an existing property fails rather than setting it to null. Replacement values are assigned by reference, not copied.

## Indexed Merge {#indexed-merge}

Indexed Merge is an SJF4J extension for recursive updates where object members merge by key and array elements merge by index. Unlike RFC 7396, it can update selected array positions without replacing the entire array.

```java
JsonObject state = JsonObject.of(
        "items", JsonArray.of(10, 20, 30, 40),
        "config", JsonObject.of("a", 1));

JsonObject changes = JsonObject.of(
        "items", JsonArray.of(null, 25, null),
        "config", JsonObject.of("b", 2));

Patches.mergeIndexed(state, changes, true, false);

// {
//   "items": [10, 25],
//   "config": {"a": 1, "b": 2}
// }
```

The method mutates the target and returns `void`; it never replaces the root. A null root or patch, scalar roots, and mismatched root container shapes are no-ops. `JsonObject` and `JsonArray` also expose `mergeIndexed(patch, overwrite, deepCopy)`.

### Overwrite and copying

| Parameter | Behavior |
| --- | --- |
| `overwrite = true` | Assign patch values over existing values |
| `overwrite = false` | Fill missing or null target values; preserve existing non-null values |
| `deepCopy = true` | Deep-copy assigned composite values |
| `deepCopy = false` | Share assigned composite values by reference |

Matching object and array containers recurse with either overwrite setting. Therefore, `overwrite = false` can fill nested defaults without replacing an existing object. Existing same-shaped containers are merged in place even when `deepCopy = true`; the flag applies to newly assigned composite values, not to the existing target graph.

Object null is a normal assigned value. It does not remove the member.

### Array updates and truncation

For array-to-array merges, null has positional meaning:

- A non-final null skips that index.
- A final null truncates the target to the preceding length.
- Truncation is independent of `overwrite`.
- An empty patch array is a no-op.
- Consecutive new indexes can be appended, but skipped indexes do not create holes.

For an initial array `[10, 20, 30, 40]` and `overwrite = true`:

| Patch | Result | Meaning |
| --- | --- | --- |
| `[1]` | `[1,20,30,40]` | Replace index 0; keep the tail |
| `[null,25,35]` | `[10,25,35,40]` | Skip index 0 |
| `[null,25,null]` | `[10,25]` | Skip, update, then truncate |
| `[null]` | `[]` | Clear the array |
| `[]` | `[10,20,30,40]` | No change |
| `[1,2,3,4,5]` | `[1,2,3,4,5]` | Replace and append |

Do not use a final null to represent a skipped last index. If an array patch is assigned into a non-array target slot, its final null truncation sentinel is removed before assignment; other null elements are retained.

A Java `Set` is not an indexed array and is rejected for positional array merges. Fixed-size Java arrays cannot be truncated and fail when truncation is requested.

## Patching Java Models {#patching-java-models}

Patch paths use JSON-facing property names, including names from `@NodeProperty` and the configured naming strategy. The target's actual Java representation determines which writes are supported.

| Representation | Mutation rules |
| --- | --- |
| Mutable `Map` / `JsonObject` | Add, replace, and remove members |
| Ordinary POJO | Write settable declared properties; no arbitrary new or removed properties |
| JOJO | Write declared properties and add/remove dynamic members; declared members cannot be removed |
| Mutable `List` / `JsonArray` | Replace, insert, append, and remove elements as supported |
| Java array | Replace existing elements only; cannot resize |
| `Set` | No positional insertion, replacement, or removal |
| Record / immutable container | Do not assume members are writable; mutable descendants may still be updated |

Patch writes are structural node operations, not a general-purpose conversion API. Supply values compatible with the target property types. Use [Object Mapping](/docs/mapping) when conversion or construction of another Java model is required.

Optional wrappers are traversed transparently. JSON Patch `test` uses JSON equality rather than Java reference identity; `copy` preserves supported wrapper structure.

## Mutation and failure semantics {#mutation-and-copying}

Patch operations are not transactions. If an operation fails after earlier operations have mutated the target, those earlier changes remain. The same partial-update rule applies to Merge Patch and Indexed Merge.

| Operation | Value ownership |
| --- | --- |
| JSON Patch `add` / `replace` / `ensurePut` | Retain the supplied payload by reference |
| JSON Patch `copy` | Deep-copy the selected source value |
| JSON Patch `move` | Transfer the original source value |
| `Patches.diff()` | Retain payload references from the target graph |
| `Patches.merge()` | Assign replacement values by reference |
| `Patches.mergeIndexed()` | Copy assigned composite values only when `deepCopy = true` |

Use `copyApply()` when the original supported target and built-in operation payloads must remain unchanged if application fails. Its isolation follows SJF4J deep-copy behavior; unsupported values, custom handlers, and codecs must satisfy their own contracts.

## Custom Patch Operations {#advanced-usage}

Register an application-specific operation with `OperationRegistry.register()`. A handler receives the current root and a `PatchOperation`, then returns the resulting root. It can mutate the existing root or return a replacement.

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
    return target;
});
```

Register custom operations during application startup. Registration is global and insert-only: an existing name cannot be registered again, including standard operation names. Choose a distinct application-specific name. Custom handlers may implement `validate(PatchOperation)` for target-independent structural checks; validation should be repeatable and side-effect-free.

**API Reference (latest release):** [JsonPatch](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/JsonPatch.html) · [Patches](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/Patches.html) · [PatchOperation](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/PatchOperation.html) · [DiffStrategy](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/DiffStrategy.html) · [OperationRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/OperationRegistry.html)

## Performance

The following results use the deterministic Fabien Users fixture at 100 KB. The Full run used Temurin JDK 25.0.5.1, three independent forks, and Best 2 Mean latency. Parsing, fixture construction, and patch serialization are outside the timed methods. Lower latency and allocation are better; allocation is the JMH GC `B/op` measurement.

### Apply — 100 KB, in-place round-trip

One invocation applies the 11-operation forward patch and its inverse (21 operations total). This is a round-trip measurement, not the cost of one individual operation.

| Implementation | Input | Latency (ns/op) | Allocation (B/op) | Speedup |
| --- | --- | ---: | ---: | ---: |
| zjsonpatch | Jackson2 JsonNode | 30,839.6 | 70,296.2 | 1.000× |
| SJF4J | Jackson2 JsonNode | 3,882.3 | 1,512.0 | **7.944×** |
| SJF4J | Map/List | 2,209.9 | 1,536.0 | — |

The speedup is calculated only for the like-for-like Jackson2 JsonNode comparison. zjsonpatch has no Map/List API, so the Map/List result is shown without a cross-representation ratio.

### Diff — 100 KB

Diff measures patch generation only. zjsonpatch Default uses LCS with Move/Copy normalization; No Move/Copy uses the same LCS without that post-processing. The implementations use different input representations and array algorithms; ratios are therefore reported only between variants within the same library and representation. Patch byte sizes are produced by each implementation's serializer and are not a normalized cross-library format.

| Implementation | Input | Latency (ns/op) | Allocation (B/op) | Operations | Patch size (UTF-8 bytes) | Within-model speedup |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| zjsonpatch Default | Jackson2 JsonNode | 561,546.1 | 821,388.0 | 123 | 10,393 | 1.000× |
| zjsonpatch No Move/Copy | Jackson2 JsonNode | 354,396.6 | 315,962.5 | 133 | 13,187 | 1.585× |
| SJF4J Indexed | Map/List | 273,457.9 | 699,569.9 | 4,417 | 373,352 | 1.000× |
| SJF4J Myers | Map/List | 111,089.9 | 105,856.8 | 133 | 12,779 | **2.462×** |

SJF4J Myers is 2.462× faster than SJF4J Indexed in this Map/List workload and emits 133 operations instead of 4,417. The zjsonpatch variants use Jackson2 JsonNode and are shown for context; their latency must not be used to claim a cross-library Diff speedup against SJF4J Map/List.

These are workload-specific measurements, not universal performance guarantees. See the [Patch benchmark summary](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/patch-benchmark.md) for methodology and reproduction commands, and the [full 10/100 KB report](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/patch/2026-12-14-fabien-users-full.md) for all cases, including Copy Apply and raw measurement details.
