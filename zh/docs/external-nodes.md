---
title: "External Nodes"
description: "直接操作原生 JSON 树，并通过自定义 ExternalNode 适配器扩展 SJF4J。"
translationSourceSha: "cb6b68ae17de45b1a51dd27fed6de3ce423735b8"
---

# External Nodes {#external-nodes}

SJF4J 将受支持的第三方 JSON 树纳入 [OBNT 模型](/docs/modeling)。使用 `ExternalNode` Adapter 可以直接导航、校验、映射、复制、修改或序列化外部表示，无须先转换为 Java Map、List 或 POJO。Adapter 描述内存中的节点模型；[Backend](/docs/backends) 提供 JSON/YAML Binding。

## 支持的原生模型 {#supported-native-models}

| 第三方库 | Adapter 根类型 | Backend 模块 |
| --- | --- | --- |
| Jackson 2.x | `com.fasterxml.jackson.databind.JsonNode` | `sjf4j-backend-jackson2` |
| Jackson 3.x | `tools.jackson.databind.JsonNode` | `sjf4j-backend-jackson3` |
| Gson | `com.google.gson.JsonElement` | `sjf4j-backend-gson` |
| JSON-P | `jakarta.json.JsonValue` | `sjf4j-backend-jsonp` |

对应模块提供 Adapter 及其 Runtime Service Provider。这些模型不需要自行实现 Adapter 或手动注册。参阅 [Installation](/docs/installation) 和 [Backends & Formats](/docs/backends)。

## Runtime 使用方式 {#runtime-usage}

### Gson 示例 {#example-gson}

将 `sjf4j-backend-gson` 加入应用 Classpath 后，即可使用与普通 Java 对象相同的 `Nodes` API 操作 Gson 原生值：

```java
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;

JsonObject user = new JsonObject();
user.addProperty("name", "Alice");

JsonType type = JsonType.of(user); // OBJECT
String name = Nodes.toString(Nodes.getInObject(user, "name")); // "Alice"

Nodes.putInObject(user, "active", new JsonPrimitive(true));
```

对象仍是 Gson 的 `JsonObject`。读取返回原生子节点；写入必须使用 Adapter 接受的值，在此为 `JsonElement` 或 Java null。结构写入不会隐式将 Java 字符串或 POJO 转换为原生节点。需要表示转换时使用 `Sjf4j.convert()`。

### 导航与遍历 {#navigation-and-traversal}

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

路径查询支持跨表示访问，包括嵌入 Java 对象中的 External Node。除非请求类型转换，否则结果保留原始表示。参阅 [Navigating](/docs/navigating)。

### 校验与补丁 {#validation-and-patching}

```java
SchemaPlan plan = JsonSchema.fromJson(
        "{\"type\":\"object\",\"required\":[\"name\"]}").formulate();

boolean valid = plan.isValid(user); // true

JsonPatch patch = new JsonPatch();
patch.add(new PatchOperation(PatchOperation.STD_REPLACE,
        JsonPointer.parse("/name"), new JsonPrimitive("Bob"), null));

Object updated = patch.apply(user);
```

Schema 校验基于外部节点的 JSON 形态。应用补丁时提供与原生模型兼容的 Payload，并接收可能被替换的返回根。参阅 [Validating](/docs/validating) 和 [Patching](/docs/patching)。

## Mapping 与 Binding {#mapping-and-binding}

### 表示转换 {#converting-representations}

使用 `Sjf4j.convert()` 在外部模型和其他受支持的 Java 表示之间转换。浅层投影保留子节点引用，类型化转换则请求指定的目标成员类型：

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

类型兼容的值可能直接复用。构造不同的 External 表示时，框架创建原生容器，并将直接子节点转换为 Adapter 声明的 `childType()`。构造需要兼容的 Factory 和可写容器；不可变原生容器不能通过此 Mapping 契约构造。参阅 [Mapping](/docs/mapping)。

### 读写 JSON {#reading-and-writing-json}

当 Adapter 提供所需读取和遍历操作时，可以通过受支持的 Binding Backend 序列化已有 External Node。直接将 JSON 读入原生目标需要 Binding 支持该目标；仅有 Adapter 不代表所有 Runtime Streaming 目标都可读取。对于自定义原生表示，可使用第三方库的解析器，或先读取普通 OBNT 数据再显式转换：

```java
Sjf4j sjf = new Sjf4j();

Object raw = sjf.fromJson("{\"name\":\"Alice\"}");
com.google.gson.JsonObject nativeObject = sjf.convert(
        raw, com.google.gson.JsonObject.class);

String json = sjf.toJsonString(nativeObject);
```

此显式转换不同于直接 Streaming Binding。Compiled Binder 可以通过 Adapter 的 Factory 与写入方法构造受支持的局部 External 目标。参阅 [Binding](/docs/binding)。

## Null 与存在性 {#null-and-presence}

结构访问保留第三方库原生 null 表示。存在的 null 与缺失成员不同，即使两次读取都返回 Java null。应使用存在性检查，而不是仅检查返回值：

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

| 操作 | Null 行为 |
| --- | --- |
| 结构读取 / 遍历 | 保留原始原生子节点 |
| 存在性检查 | 已存在的 null 成员或元素返回 true |
| 严格标量提取 | JSON null 节点返回 Java null |
| 转换为不同表示 | 将 JSON null 转换为 Java null |
| 同类型复用 / 复制 | 在受支持时保留原生 null 表示 |
| 容器写入 Java null | 存储 JSON null，不删除成员 |

框架处理 null 转换，不调用 `createValueNode(null)`。原生 null 节点仍用于结构操作，不应在 Getter 内将其归一化。

## 可变性与复制 {#mutability-and-copying}

原生表示保留自身修改能力。Gson 和 Jackson 的 Object/Array 树支持写入；JSON-P 的 Object/Array 树不可变。不可变树可读取、校验、序列化和复制，但不能原地修改，也不能通过可变 External 容器 Factory 构造。使用 JSON-P 自身的 Parser 或 Builder 创建其原生容器。

```java
com.google.gson.JsonObject root = com.google.gson.JsonParser.parseString(
        "{\"profile\":{\"name\":\"Alice\"}}").getAsJsonObject();

com.google.gson.JsonObject shallow = Nodes.copy(root);
com.google.gson.JsonObject deep = Sjf4j.global().deepCopy(root);

root.getAsJsonObject("profile").addProperty("name", "Bob");
// shallow.profile.name is "Bob"
// deep.profile.name is "Alice"
```

`Nodes.copy()` 仅复制外层容器，共享直接子节点。`Sjf4j.deepCopy()` 递归复制可变子树。深复制可以复用不可变节点。Adapter 未实现所需复制或修改操作时会失败，而不会静默创建不兼容的表示。

## Adapter 契约 {#adapter-contract}

### 节点与子节点类型 {#node-and-child-types}

`ExternalNode<N, C>` 区分被适配根类型 `N` 与直接子节点公共类型 `C`。

| 表示 | 声明 |
| --- | --- |
| 同构树 | `ExternalNode<JsonElement, JsonElement>` |
| 异构 Object | `ExternalNode<Document, Object>` |
| 类型化子节点 Object | `ExternalNode<Rows, Row>` |
| 纯标量节点 | `ExternalNode<TextNode, Object>` |

实现 `nodeType()`、`childType()` 与 `jsonType(node)`。返回非 null 节点的实际 JSON 形态，而非仅根据 Java 类判断。具体子类型能确定形态时，可实现 `jsonTypeOfClass(clazz)`；否则返回 `JsonType.UNKNOWN`。Adapter 可以仅支持部分 JSON 形态。

针对原生类层次使用共同根，而非为父类型和子类型分别定义重叠 Adapter。同一发现作用域中每种节点类型最多匹配一个 Adapter。不要将 `Object` 或 String、Number、Map、List 等原生 OBNT 类型作为 Adapter 根。即使第三方库为更广泛的节点层次提供 Adapter，原生 Map/List 实现仍保留正常结构分类。

### 读取与遍历操作 {#read-and-traversal-operations}

根据支持的形态和使用需求实现操作：

| 能力 | 方法 |
| --- | --- |
| 标量提取 | `toString`、`toNumber`、`toBoolean` |
| Object 查找 | `getInObject`、`containsInObject`、`sizeInObject` |
| Object 遍历 | `forEachObject`、`anyMatchObject`、`keySetInObject`、`entrySetInObject` |
| Array 查找 | `getInArray`、`sizeInArray` |
| Array 遍历 | `forEachArray`、`anyMatchInArray`、`iteratorInArray` |
| 存在性元数据 | `getAccessInObject`、`getAccessInArray` |

待操作节点参数非 null。严格标量方法只接受对应 JSON 标量形态或原生 JSON null。不要在这些方法中将字符串强转为数字、数字强转为字符串或 Object 强转为布尔值；SJF4J 通过 `Nodes.asString()`、`asNumber()` 和 `asBoolean()` 提供宽松转换。如果 Adapter 支持原生 JSON null，三个标量方法均须对其返回 Java null。

若提供 Object Key 和 Entry 集合，它们必须是实时底层视图。可变视图支持删除并验证 Entry 替换值；不可变视图拒绝修改。Array 访问按 `size + index` 归一化负索引。无效读取返回 Java null；存在性元数据必须区分有效 null 元素与越界索引。默认读取 Access Helper 根据读取、成员存在性及大小确定是否存在。

### 修改与 Access 元数据 {#mutation-and-access-metadata}

| 能力 | 方法 |
| --- | --- |
| Object 写入 | `putInObject`、`removeInObject` |
| Object 批量更新 | `replaceAllInObject`、`removeIfInObject` |
| Array 写入 | `setInArray`、`addInArray`（追加与插入）、`removeInArray` |
| 可写 Access 元数据 | `putAccessInObject`、`putAccessInArray` |

Object put 与 Array set/remove 返回先前的原生值。Array set/remove 需要已存在的归一化索引；按索引 add 允许零到 size。所有受支持的写入必须验证值表示是否合法，并将 null 存为 JSON null，而非删除成员。无效形态和值抛出 `NodeException`。

对于 `ensurePut()` 等自动路径创建，实现可写 Access 元数据：`out.node` 为当前子节点，`out.type` 为可写 Java 类型，`out.puttable` 表示该位置是否可写。类型通常为 `childType()`，也可为特定成员更精确的类型。null Array 索引表示追加；对于可扩容 Array，已有索引及等于 size 的索引可写。不可变 Adapter 不实现写入操作。

### Factory 与复制 {#factories-and-copies}

| 方法 | 契约 |
| --- | --- |
| `createValueNode(value)` | 从非 null String、Number 或 Boolean 创建非 null 原生标量 |
| `createObjectNode(clazz)` | 创建与请求目标类兼容的可变原生 Object |
| `createArrayNode(clazz)` | 创建与请求目标类兼容的可变原生 Array |
| `copy(node)` | 浅复制外层容器，共享子节点 |
| `deepCopy(node)` | 递归复制可变子树；可复用不可变树 |

Factory 不负责转换任意 Java 容器或 POJO。框架遍历源、转换子节点并写入新创建的目标。不要通过可变 Factory 契约实现自定义不可变容器构造。不支持的操作保留默认实现或抛出 `ExternalNode.unsupported(operation)`。默认标量复制返回同一节点；可变容器如需支持递归复制必须实现 deepCopy。

## 添加自定义 ExternalNode {#adding-a-custom-externalnode}

以下示例适配一个简单文档模型，其成员可以包含普通 Java 值或其他 OBNT 节点。它仅支持 Object 形态，用于展示异构 `ExternalNode<Document, Object>`，不依赖特定 JSON 库。

### 实现 Adapter {#1-implement-externalnode}

```java
// Document.java
package com.example.sjf4j;

import java.util.LinkedHashMap;
import java.util.Map;

public final class Document {
    public final Map<String, Object> members = new LinkedHashMap<>();
}
```

需要实现 Adapter 时可展开以下完整示例；Factory、遍历与修改契约见上一节。

::: details 完整 DocumentNode 实现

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

此处原生模型直接存储 Java null，因此存在性由 `containsKey()` 判定，而非由读取值决定。子节点是普通 OBNT 值；Document 自身的标量及 Array 操作仍不受支持。嵌套 Map、List 及其他已注册节点类型仍可通过自身表示遍历。递归复制使用子节点的 Runtime 注册配置。

### 提供 Adapter {#2-provide-the-adapter}

Runtime 使用时，通过 `ExternalProvider` 暴露 Adapter。Provider 应具有可访问的无参构造器：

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

### 通过 SPI 注册 {#3-registration-via-spi}

创建 `src/main/resources/META-INF/services/org.sjf4j.external.ExternalProvider`，写入 Provider 的完整类名：

```text
com.example.sjf4j.DocumentProvider
```

`ExternalRegistry` 使用 ExternalProvider 的 ClassLoader，通过 Java ServiceLoader 一次性发现 Provider。使用 SJF4J 前，将 Provider 和服务资源放入该 Classpath。没有公开的可变 Runtime 注册 API。使用 `ExternalRegistry.resolve(Document.class)` 检查发现的 Adapter。

对于可选第三方依赖，应在构造 Adapter 前检测可用性，仅在外部库缺失时返回 null。确保 Provider 类在没有外部库时仍可加载；不要捕获任意实现异常并将其视为依赖缺失。重复或重叠 Adapter 声明属于错误。

### 使用 Adapter {#4-use-it}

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

Provider 自动发现，无须显式注册。需要覆盖完整原生树的生产 Adapter 时，可分别参阅可变模型 [GsonNode](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/external/GsonNode.java) 与不可变模型 [JSON-P Adapter](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-jsonp/src/main/java/org/sjf4j/backend/jsonp/external/JsonpNode.java)。

## Compiled 使用方式 {#compiled-usage}

将自定义 Adapter 声明为 Compiled 接口字段，或从共享父接口继承。字段显式声明为具有具体 Java 类型参数的 `ExternalNode<N, C>`，不要使用 Raw Type、Wildcard 或实现类字段。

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

同一扩展接口也可由 Mapper 继承，从声明的源类型构造原生文档：

```java
@CompiledMapper
public interface DocumentMapper extends DocumentExtensions {
    Document fromMap(Map<String, String> source);
}

DocumentMapper mapper = CompiledInstances.create(DocumentMapper.class);
Document document = mapper.fromMap(
        Collections.singletonMap("name", "Alice"));
```

同一接口也可以为 Compiled Binding 提供 Adapter。以下示例读取 Object 形态的文档：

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

对于已知 External 目标，生成的 Binding 读取与 Mapping 可以使用声明的 Factory 和子节点写入方法。其他操作需要对应的读取、遍历或修改能力。局部 Adapter 仅对 Compiled 接口及其生成代码可用；字段声明不会注册到 Runtime。通过 Runtime 解析类型的操作，包括 fallback 及委托给 Runtime 的序列化，需要相应 SPI Provider。声明为 Object 的动态子节点也可能需要 Runtime 解析。参阅 [Compiled APIs](/docs/compiled#extension-scope)。

## External Nodes 与 Value Codecs {#external-nodes-and-value-codecs}

底层表示为需要保持结构可遍历的 JSON 树时，选择 ExternalNode。对于由原始 JSON 值表示的领域值，选择 [Value Codec](/docs/value-codecs)。Codec 绑定的逻辑值是原子值，即使原始编码为 Map 或 List。Adapter 暴露原始节点模型，而非将其编码为另一原始值。不要为同一模型注册相互竞争的扩展。

**API 参考（最新发布版本）：** [ExternalNode](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalNode.html) · [ExternalProvider](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalProvider.html) · [ExternalRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/external/ExternalRegistry.html)
