---
title: "External Nodes"
description: "Work directly with native JSON trees and extend SJF4J with custom ExternalNode adapters."
---

# External Nodes

SJF4J treats supported third-party JSON trees as part of its [OBNT model](/docs/modeling). Use an `ExternalNode` adapter to navigate, validate, map, copy, patch, or serialize an external representation without first converting it into a Java Map, List, or POJO. An adapter describes the in-memory node model; a [backend](/docs/backends) provides JSON/YAML binding.

## Supported Native Models {#supported-native-models}

| Library | Adapter root | Backend module |
| --- | --- | --- |
| Jackson 2.x | `com.fasterxml.jackson.databind.JsonNode` | `sjf4j-backend-jackson2` |
| Jackson 3.x | `tools.jackson.databind.JsonNode` | `sjf4j-backend-jackson3` |
| Gson | `com.google.gson.JsonElement` | `sjf4j-backend-gson` |
| JSON-P | `jakarta.json.JsonValue` | `sjf4j-backend-jsonp` |

The matching module supplies the adapter and its Runtime service provider. No adapter implementation or manual registration is required for these models. See [Installation](/docs/installation) and [Backends & Formats](/docs/backends).

## Runtime Usage

### Example: Gson {#example-gson}

With `sjf4j-backend-gson` on the application classpath, use native Gson values through the same `Nodes` APIs used for ordinary Java objects:

```java
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;

JsonObject user = new JsonObject();
user.addProperty("name", "Alice");

JsonType type = JsonType.of(user); // OBJECT
String name = Nodes.toString(Nodes.getInObject(user, "name")); // "Alice"

Nodes.putInObject(user, "active", new JsonPrimitive(true));
```

The object is still a Gson `JsonObject`. Reads return native children, and writes require values accepted by the adapter, in this case `JsonElement` or Java null. Structural writes do not implicitly convert a Java string or POJO into a native node. Use `Sjf4j.convert()` for representation conversion.

### Navigation and traversal

```java
JsonObject user = com.google.gson.JsonParser.parseString(
        "{\"name\":\"Alice\",\"tags\":[\"admin\",\"reader\"]}")
        .getAsJsonObject();

Object name = JsonPointer.parse("/name").getNode(user);
Object lastTag = Nodes.getInArray(user.get("tags"), -1);

List<Object> tags = JsonPath.parse("$.tags[*]").find(user);

Nodes.forEachObject(user, (key, value) ->
        System.out.println(key + ": " + value));
```

Path queries work across supported representations, including an external node nested inside a Java object. Results retain the original representation unless a typed conversion is requested. See [Navigating](/docs/navigating).

### Validation and patching

```java
SchemaPlan plan = JsonSchema.fromJson(
        "{\"type\":\"object\",\"required\":[\"name\"]}").formulate();

boolean valid = plan.isValid(user); // true

JsonPatch patch = new JsonPatch();
patch.add(new PatchOperation(PatchOperation.STD_REPLACE,
        JsonPointer.parse("/name"), new JsonPrimitive("Bob"), null));

Object updated = patch.apply(user);
```

Schema validation operates on the external JSON shape. For patching, provide native-compatible payloads and capture the returned root, which may be replaced. See [Validating](/docs/validating) and [Patching](/docs/patching).

## Mapping and Binding

### Converting representations

Use `Sjf4j.convert()` to convert between an external model and another supported Java representation. A shallow projection keeps child references, whereas a typed conversion requests the specified target member types:

```java
Sjf4j sjf = new Sjf4j();

com.google.gson.JsonObject user = new com.google.gson.JsonObject();
user.addProperty("name", "Alice");

Map<String, Object> view = Nodes.toMap(user);
// view.get("name") is a Gson JsonPrimitive

Map<String, String> strings = sjf.convert(
        user, new TypeReference<Map<String, String>>() {});

com.google.gson.JsonObject nativeObject = sjf.convert(
        Collections.singletonMap("name", "Bob"),
        com.google.gson.JsonObject.class);
```

Compatible values may be reused. When constructing a different external representation, the framework creates native containers and converts their direct children to the adapter's declared `childType()`. Construction requires a compatible factory and writable container; immutable native containers cannot be constructed through this mapping contract. See [Mapping](/docs/mapping).

### Reading and writing JSON

Existing external nodes can be serialized through a supported binding backend when their adapter provides the required read and traversal operations. Reading JSON directly into a native target requires binding support for that target. An adapter alone does not make every Runtime streaming target readable. For a custom native representation, use the library's parser or read ordinary OBNT data and then explicitly convert it:

```java
Sjf4j sjf = new Sjf4j();

Object raw = sjf.fromJson("{\"name\":\"Alice\"}");
com.google.gson.JsonObject nativeObject = sjf.convert(
        raw, com.google.gson.JsonObject.class);

String json = sjf.toJsonString(nativeObject);
```

This explicit conversion is different from direct streaming binding. Compiled binders can construct supported local external targets using the adapter's factories and writes. See [Binding](/docs/binding).

## Null and Presence

Structural access preserves a library's native null representation. A present null and a missing member are different, even when both reads return Java null. Use presence checks rather than checking only the returned value:

```java
com.google.gson.JsonObject data = new com.google.gson.JsonObject();
Nodes.putInObject(data, "note", null);

Object note = Nodes.getInObject(data, "note");
// note == com.google.gson.JsonNull.INSTANCE

boolean present = Nodes.containsInObject(data, "note"); // true
boolean missing = Nodes.containsInObject(data, "other"); // false
JsonType type = JsonType.of(note); // NULL

String text = Nodes.toString(note); // Java null
```

| Operation | Null behavior |
| --- | --- |
| Structural get / traversal | Preserve the original native child |
| Presence check | True for an existing null member or element |
| Strict scalar extraction | Return Java null for a JSON null node |
| Conversion to a different representation | Map JSON null to Java null |
| Same-type reuse / copy | Preserve native null representation when supported |
| Container write with Java null | Store JSON null; do not delete the member |

The framework handles null conversion without calling `createValueNode(null)`. Native null nodes are still useful for structural operations; do not normalize them inside getters.

## Mutability and Copying

Native representations retain their own mutation capabilities. Gson and Jackson object/array trees support writes; JSON-P object/array trees are immutable. An immutable tree can be read, validated, serialized and copied, but cannot be modified in place or constructed through mutable external-container factories. Use JSON-P's own parser or builders to create its native containers.

```java
com.google.gson.JsonObject root = com.google.gson.JsonParser.parseString(
        "{\"profile\":{\"name\":\"Alice\"}}").getAsJsonObject();

com.google.gson.JsonObject shallow = Nodes.copy(root);
com.google.gson.JsonObject deep = Sjf4j.global().deepCopy(root);

root.getAsJsonObject("profile").addProperty("name", "Bob");
// shallow.profile.name is "Bob"
// deep.profile.name is "Alice"
```

`Nodes.copy()` copies only the outer container, sharing direct children. `Sjf4j.deepCopy()` recursively copies mutable subtrees. Immutable nodes may be reused by deep copy. An adapter that does not implement a required copy or mutation fails rather than silently creating an incompatible representation.

## Adapter Contract {#adapter-contract}

### Node and child types

`ExternalNode<N, C>` separates the adapted root type `N` from the common direct child type `C`.

| Representation | Declaration |
| --- | --- |
| Homogeneous tree | `ExternalNode<JsonElement, JsonElement>` |
| Heterogeneous object | `ExternalNode<Document, Object>` |
| Object with typed children | `ExternalNode<Rows, Row>` |
| Scalar-only node | `ExternalNode<TextNode, Object>` |

Implement `nodeType()`, `childType()` and `jsonType(node)`. Return the actual JSON shape of a non-null node, not the shape of its Java class alone. Optionally implement `jsonTypeOfClass(clazz)` when a concrete subtype guarantees a shape; otherwise return `JsonType.UNKNOWN`. An adapter may support only a subset of JSON shapes.

Use a common root for a native class hierarchy rather than separate overlapping adapters for its parent and children. Each node type must resolve to at most one adapter in a discovery scope. Do not adapt `Object` or native OBNT types such as String, Number, Map or List as adapter roots. Native Map/List implementations retain normal structural classification even when a library also provides an adapter for a broader node hierarchy.

### Read and traversal operations

Implement the operations required by your supported shapes and intended use:

| Capability | Methods |
| --- | --- |
| Scalar extraction | `toString`, `toNumber`, `toBoolean` |
| Object lookup | `getInObject`, `containsInObject`, `sizeInObject` |
| Object traversal | `forEachObject`, `anyMatchObject`, `keySetInObject`, `entrySetInObject` |
| Array lookup | `getInArray`, `sizeInArray` |
| Array traversal | `forEachArray`, `anyMatchInArray`, `iteratorInArray` |
| Presence metadata | `getAccessInObject`, `getAccessInArray` |

Node arguments are non-null. Strict scalar methods accept only the matching JSON scalar shape, or native JSON null. Do not coerce strings to numbers, numbers to strings, or objects to booleans in these methods; SJF4J supplies lenient conversions through `Nodes.asString()`, `asNumber()` and `asBoolean()`. If the adapter supports native JSON null, all three scalar methods must return Java null for it.

Object keys and entries, when exposed, are live backing views. Mutable views support removal and validate entry replacement; immutable views reject mutation. Array access normalizes negative indexes as `size + index`. Invalid gets return Java null; presence metadata must distinguish a valid null element from an out-of-range index. Default read access helpers derive presence from lookup, containment and size.

### Mutation and access metadata

| Capability | Methods |
| --- | --- |
| Object writes | `putInObject`, `removeInObject` |
| Bulk object updates | `replaceAllInObject`, `removeIfInObject` |
| Array writes | `setInArray`, `addInArray` (append and insert), `removeInArray` |
| Writable access metadata | `putAccessInObject`, `putAccessInArray` |

Object put and array set/remove return the previous native value. Array set/remove require an existing normalized index; indexed add permits zero through size. All supported writes must validate the accepted value representation and store null as JSON null rather than removing an entry. Invalid shapes and values throw `NodeException`.

For automatic path creation such as `ensurePut()`, implement writable access metadata: set `out.node` to the current child, `out.type` to the writable Java type, and `out.puttable` to whether the slot can be written. The type is normally `childType()`, but can be more specific for a particular member. A null array index means append; existing indexes and index equal to size are puttable for resizable arrays. An immutable adapter leaves writable operations unsupported.

### Factories and copies

| Method | Contract |
| --- | --- |
| `createValueNode(value)` | Create a non-null native scalar from non-null String, Number or Boolean |
| `createObjectNode(clazz)` | Create a mutable native object compatible with the requested target class |
| `createArrayNode(clazz)` | Create a mutable native array compatible with the requested target class |
| `copy(node)` | Shallow-copy an outer container; share children |
| `deepCopy(node)` | Recursively copy mutable subtrees; immutable trees may be reused |

Factories do not convert arbitrary Java containers or POJOs. The framework traverses the source, converts children and writes them into a newly created target. Do not implement custom immutable-container construction through the mutable factory contract. If an operation is unsupported, leave its default implementation or throw `ExternalNode.unsupported(operation)`. The default scalar copy returns the same node; mutable containers must implement deep copy to support recursive copying.

## Adding a Custom ExternalNode {#adding-a-custom-externalnode}

The following example adapts a small document model whose members can contain ordinary Java values or other OBNT nodes. It supports only the object shape, illustrating a heterogeneous `ExternalNode<Document, Object>` without depending on a particular JSON library.

### Implement the adapter {#1-implement-externalnode}

```java
// Document.java
package com.example.sjf4j;

import java.util.LinkedHashMap;
import java.util.Map;

public final class Document {
    public final Map<String, Object> members = new LinkedHashMap<>();
}
```

The following complete implementation is available when needed; the factory, traversal and mutation contracts are described above.

::: details Complete DocumentNode implementation

```java
// DocumentNode.java
package com.example.sjf4j;

import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BiFunction;
import java.util.function.BiPredicate;

import org.sjf4j.JsonType;
import org.sjf4j.Sjf4j;
import org.sjf4j.external.ExternalNode;
import org.sjf4j.node.NodeWalker;

public final class DocumentNode implements ExternalNode<Document, Object> {
    @Override
    public Class<Document> nodeType() {
        return Document.class;
    }

    @Override
    public Class<Object> childType() {
        return Object.class;
    }

    @Override
    public JsonType jsonType(Document node) {
        return JsonType.OBJECT;
    }

    @Override
    public JsonType jsonTypeOfClass(Class<?> type) {
        return type == Document.class ? JsonType.OBJECT : JsonType.UNKNOWN;
    }

    @Override
    public Object getInObject(Document node, String key) {
        return node.members.get(key);
    }

    @Override
    public boolean containsInObject(Document node, String key) {
        return node.members.containsKey(key);
    }

    @Override
    public int sizeInObject(Document node) {
        return node.members.size();
    }

    @Override
    public void forEachObject(Document node, BiConsumer<String, ? super Object> consumer) {
        node.members.forEach(consumer);
    }

    @Override
    public boolean anyMatchObject(Document node, BiPredicate<String, ? super Object> predicate) {
        for (Map.Entry<String, Object> entry : node.members.entrySet()) {
            if (predicate.test(entry.getKey(), entry.getValue())) return true;
        }
        return false;
    }

    @Override
    public Set<String> keySetInObject(Document node) {
        return node.members.keySet();
    }

    @Override
    public Set<Map.Entry<String, Object>> entrySetInObject(Document node) {
        return node.members.entrySet();
    }

    @Override
    public Object putInObject(Document node, String key, Object value) {
        return node.members.put(key, value);
    }

    @Override
    public Object removeInObject(Document node, String key) {
        return node.members.remove(key);
    }

    @Override
    public boolean replaceAllInObject(Document node, BiFunction<String, Object, Object> mapper) {
        boolean changed = false;
        for (Map.Entry<String, Object> entry : node.members.entrySet()) {
            Object previous = entry.getValue();
            Object next = mapper.apply(entry.getKey(), previous);
            if (next != previous) {
                entry.setValue(next);
                changed = true;
            }
        }
        return changed;
    }

    @Override
    public boolean removeIfInObject(Document node, BiPredicate<String, ? super Object> predicate) {
        return node.members.entrySet().removeIf(
                entry -> predicate.test(entry.getKey(), entry.getValue()));
    }

    @Override
    public void putAccessInObject(Document node, String key, NodeWalker.Access out) {
        out.node = node.members.get(key);
        out.type = Object.class;
        out.puttable = true;
    }

    @Override
    public Document createObjectNode(Class<?> type) {
        if (type != Document.class) throw ExternalNode.unsupported("createObjectNode");
        return new Document();
    }

    @Override
    public Document copy(Document node) {
        Document result = new Document();
        result.members.putAll(node.members);
        return result;
    }

    @Override
    public Document deepCopy(Document node) {
        Document result = new Document();
        node.members.forEach((key, value) ->
                result.members.put(key, Sjf4j.global().deepCopy(value)));
        return result;
    }
}
```

:::

Here the native model stores Java null directly, so presence is determined by `containsKey()`, not by the retrieved value. Its children are ordinary OBNT values; all scalar and array operations on Document itself remain unsupported. Nested Maps, Lists and other registered node types can still be traversed through their own representations. The recursive copy uses Runtime registrations for children.

### Provide the adapter {#2-provide-the-adapter}

For Runtime use, expose the adapter through an `ExternalProvider`. The provider should have an accessible no-argument constructor:

```java
// DocumentProvider.java
package com.example.sjf4j;

import org.sjf4j.external.ExternalNode;
import org.sjf4j.external.ExternalProvider;

public final class DocumentProvider implements ExternalProvider {
    @Override
    public ExternalNode<?, ?> externalNode() {
        return new DocumentNode();
    }
}
```

### Registration via SPI {#3-registration-via-spi}

Create `src/main/resources/META-INF/services/org.sjf4j.external.ExternalProvider` containing the provider's fully qualified class name:

```text
com.example.sjf4j.DocumentProvider
```

`ExternalRegistry` discovers providers once through Java ServiceLoader using the classloader of ExternalProvider. Put the provider and service resource on that classpath before using SJF4J. There is no public mutable runtime registration API. Use `ExternalRegistry.resolve(Document.class)` to inspect the discovered adapter.

For optional third-party dependencies, detect availability before constructing the adapter and return null only when the external library is absent. Keep the provider class loadable without the library; do not catch arbitrary implementation errors and treat them as absence. Duplicate or overlapping adapter declarations are errors.

### Use the adapter {#4-use-it}

```java
Document document = new Document();
Nodes.putInObject(document, "name", "Alice");
Nodes.putInObject(document, "note", null);

String name = Nodes.toString(Nodes.getInObject(document, "name"));
boolean hasNote = Nodes.containsInObject(document, "note"); // true

JsonPath.parse("$.profile.city").ensurePut(document, "Paris");

Sjf4j sjf = new Sjf4j();
String json = sjf.toJsonString(document);

Document converted = sjf.convert(
        Collections.singletonMap("name", "Bob"), Document.class);
```

The provider is discovered automatically; no explicit registration is needed. For production adapters covering a complete native tree, refer to the [GsonNode](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/external/GsonNode.java) and [JSON-P adapter](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-jsonp/src/main/java/org/sjf4j/backend/jsonp/external/JsonpNode.java) for mutable and immutable examples respectively.

## Compiled Usage {#compiled-usage}

Declare custom adapters as interface fields on a compiled interface, or inherit them from a shared superinterface. Use the explicit declared type `ExternalNode<N, C>` with concrete Java type arguments, not a raw type, wildcard or implementation-class field.

```java
public interface DocumentExtensions {
    ExternalNode<Document, Object> DOCUMENT = new DocumentNode();
}

@CompiledNavigator
public interface DocumentNavigator extends DocumentExtensions {
    @GetByPath("$.name")
    Object name(Document root);
}

DocumentNavigator navigator = CompiledInstances.create(DocumentNavigator.class);
Object name = navigator.name(document);
```

The same extension interface can be inherited by a mapper to construct native documents from a declared source type:

```java
@CompiledMapper
public interface DocumentMapper extends DocumentExtensions {
    Document fromMap(Map<String, String> source);
}

DocumentMapper mapper = CompiledInstances.create(DocumentMapper.class);
Document document = mapper.fromMap(
        Collections.singletonMap("name", "Alice"));
```

The same interface can provide the adapter for Compiled Binding. This example reads an object-shaped document:

```java
@CompiledBinder
public interface DocumentBinder extends DocumentExtensions {
    @Read Document read(String json);
    @Write String write(Document document);
}

DocumentBinder binder = CompiledInstances.create(DocumentBinder.class);
Document doc = binder.read("{\"name\":\"Alice\"}");
// Writing through Runtime requires the SPI provider above.
String json = binder.write(doc);
```

For a known external target, generated binding reads and mapping can use the declared factories and child writes. Other operations require the relevant read, traversal or mutation capabilities. A local adapter is available only to the compiled interface and its generated code; declaring a field does not register it with Runtime. Operations resolving types through Runtime, including fallback and serialization that delegates to Runtime, require the corresponding SPI provider. Dynamic children declared as Object may also need Runtime resolution. See [Compiled APIs](/docs/compiled#extension-scope).

## External Nodes and Value Codecs

Choose an ExternalNode when the underlying representation is a JSON tree that should remain structurally traversable. Choose a [Value Codec](/docs/value-codecs) for a domain value represented by a raw JSON value. A codec-bound logical value is atomic, even when its raw encoding is a Map or List. An adapter exposes the original node model instead of encoding it into a separate raw value. Do not register competing extensions for the same model.

**API Reference (latest release):** [ExternalNode](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalNode.html) · [ExternalProvider](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalProvider.html) · [ExternalRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalRegistry.html)
