---
title: "External Nodes"
description: "Use native JSON tree models directly with SJF4J and learn how to add an ExternalNode adapter."
---

# External Nodes

An `ExternalNode` adapter brings a third-party JSON tree into SJF4J's **OBNT (Object-Based Node Tree)** model. Structural APIs operate on native objects without converting them into Maps, Lists, or POJOs.

## Adapter Contract

- `N` is the common root type of a homogeneous native JSON tree, not `Object`.
- Every existing child is a non-null `N`, including a native JSON null. Java `null` means a missing child.
- Structural reads and traversal preserve native nodes. Scalar extraction can return Java `null` for native JSON null.
- Node arguments are non-null. Supported writes canonicalize Java `null` to native JSON null and reject incompatible values or shapes with `NodeException`.

The contract is shared by all adapters; creation, mutation, and other operations remain optional. Non-standard native nodes may be classified as `JsonType.UNKNOWN`.

## Supported Native Models

| Library | Native node type |
| --- | --- |
| Jackson 2.x | `com.fasterxml.jackson.databind.JsonNode` |
| Jackson 3.x | `tools.jackson.databind.JsonNode` |
| Gson | `com.google.gson.JsonElement` |
| JSON-P | `jakarta.json.JsonValue` |

The matching SJF4J backend module already supplies the adapter. See [Backends & Formats](/docs/backends) for dependencies.

## Example: Gson

```java
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;

JsonObject user = new JsonObject();
user.addProperty("name", "Alice");

System.out.println(JsonType.of(user)); // OBJECT

String name = Nodes.toString(Nodes.getInObject(user, "name")); // "Alice"
Nodes.putInObject(user, "active", new JsonPrimitive(true));
```

`user` remains a Gson `JsonObject`. SJF4J delegates classification, lookup, and mutation to the Gson adapter; it never builds an intermediate tree.

**Mutability follows the native model.** Gson's `JsonObject` and `JsonArray` are mutable. JSON-P's `JsonObject` and `JsonArray` are immutable, so in-place writes are not supported. Available operations depend on the adapter.

## Adding a Custom ExternalNode

The following walkthrough uses **Gson as an example of a third-party object model**. SJF4J already ships a complete Gson adapter, so you normally need only `sjf4j-backend-gson`. **Do not register this example alongside that module:** two adapters for `JsonElement` will conflict.

To try the example independently, include `sjf4j-core` and the Gson library, *without* `sjf4j-backend-gson` or the aggregate `sjf4j` artifact.

### 1. Implement ExternalNode

Implement `ExternalNode<N>` for the library's root node type. Only `nodeType()` and `jsonType()` are mandatory; implement the operations you want to expose.

```java
// ExampleGsonNode.java
package com.example.sjf4j;

import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import org.sjf4j.JsonType;
import org.sjf4j.exception.NodeException;
import org.sjf4j.external.ExternalNode;

public final class ExampleGsonNode implements ExternalNode<JsonElement> {
    @Override
    public Class<JsonElement> nodeType() {
        return JsonElement.class;
    }

    @Override
    public JsonType jsonType(JsonElement node) {
        if (node.isJsonNull()) return JsonType.NULL;
        if (node.isJsonObject()) return JsonType.OBJECT;
        if (node.isJsonArray()) return JsonType.ARRAY;
        JsonPrimitive value = node.getAsJsonPrimitive();
        if (value.isString()) return JsonType.STRING;
        if (value.isNumber()) return JsonType.NUMBER;
        if (value.isBoolean()) return JsonType.BOOLEAN;
        return JsonType.UNKNOWN;
    }

    @Override
    public JsonElement getInObject(JsonElement node, String key) {
        if (!node.isJsonObject()) throw new NodeException("expected object node");
        return node.getAsJsonObject().get(key);
    }

    @Override
    public JsonElement putInObject(JsonElement node, String key, Object value) {
        if (!node.isJsonObject()) throw new NodeException("expected object node");
        if (value != null && !(value instanceof JsonElement)) {
            throw new NodeException("expected a Gson JsonElement");
        }
        JsonObject object = node.getAsJsonObject();
        JsonElement previous = object.get(key);
        object.add(key, value == null ? JsonNull.INSTANCE : (JsonElement) value);
        return previous;
    }

    @Override
    public String toString(JsonElement node) {
        if (node.isJsonNull()) return null;
        if (node.isJsonPrimitive() && node.getAsJsonPrimitive().isString()) {
            return node.getAsString();
        }
        throw new NodeException("expected a Gson string node");
    }
}
```

This minimal adapter supports type classification, direct object lookup/mutation, and string conversion. Implement additional operations (array access, traversal, copying, and access metadata) as needed. Unimplemented operations fail fast.

### 2. Provide the adapter

```java
// ExampleGsonProvider.java
package com.example.sjf4j;

import org.sjf4j.external.ExternalNode;
import org.sjf4j.external.ExternalProvider;

public final class ExampleGsonProvider implements ExternalProvider {
    @Override
    public ExternalNode<?> externalNode() {
        return new ExampleGsonNode();
    }
}
```

If the native library is optional, check whether it is available before constructing the adapter; return `null` only when the library is absent. Keep the provider class itself loadable without that optional dependency.

### 3. Registration via SPI

Create `src/main/resources/META-INF/services/org.sjf4j.external.ExternalProvider` containing the provider's fully qualified class name:

```text
com.example.sjf4j.ExampleGsonProvider
```

`ExternalRegistry` discovers providers automatically at initialization, and SJF4J dispatches supported node operations to the matching adapter.

### 4. Use it

With the provider on the application classpath, the [Gson example above](#example-gson) works through the same `JsonType` and `Nodes` APIs. No explicit registration call is needed.

For the full production implementation, see [GsonNode](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/external/GsonNode.java) and [GsonExternalProvider](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/external/GsonExternalProvider.java). See also [ExternalNode](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-core/src/main/java/org/sjf4j/external/ExternalNode.java) and the [OBNT model](/docs/modeling).

## Compiled Usage

Declare an adapter directly on a compiled interface (or inherit it from a superinterface):

```java
@CompiledNavigator
interface ExampleNavigator {
    ExternalNode<JsonElement> GSON = new ExampleGsonNode();

    @GetByPath("$.name")
    JsonElement name(JsonElement root);
}
```

The declaration is local to generated code. Runtime operations and fallback still require the SPI registration described above. See [Compiled APIs](/docs/compiled#extension-scope).

**API Reference (latest release):** [ExternalNode](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalNode.html) · [ExternalProvider](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalProvider.html) · [ExternalRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalRegistry.html)
