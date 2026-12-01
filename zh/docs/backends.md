---
title: "后端与数据格式"
description: "选择并配置 JSON 与 YAML 后端，了解数据格式边界并接入自定义格式。"
translationSourceSha: "225224524de2e393f62e7fc752fe080e6373d0d2"
---

# 后端与数据格式 {#backends-formats}

SJF4J 为 JSON、YAML 和 Java Properties 提供统一 API，同时允许你选择底层解析器和生成器。

Format 决定文档表示；Backend 为该格式提供 Parser 与 Generator。Java 对象绑定遵循 SJF4J 自身的 [OBNT 模型](/docs/modeling) 与 [Binding](/docs/binding) 契约，而非第三方对象映射器。值编码通过 [Value Codecs](/docs/value-codecs) 独立配置。

## 支持的后端 {#supported-backends}

| 格式 | 后端 | SJF4J 模块 |
| --- | --- | --- |
| JSON | Jackson 3.x | `sjf4j-backend-jackson3` |
| JSON | Jackson 2.x | `sjf4j-backend-jackson2` |
| JSON | Gson | `sjf4j-backend-gson` |
| JSON | Fastjson2 | `sjf4j-backend-fastjson2` |
| JSON | JSON-P | `sjf4j-backend-jsonp` |
| JSON | Simple（内置） | `sjf4j-core` |
| YAML | SnakeYAML | `sjf4j-backend-snake` |
| Properties | 内置 | `sjf4j-core` |

引入所需的 SJF4J 后端模块，原生库会通过传递依赖引入。JSON-P 模块还包含默认 Runtime 实现。仅使用 `sjf4j-core` 时即可使用 JSON 与 Properties，但 YAML 需要 YAML Provider。例如使用 Jackson 2.x：

```kotlin
implementation("org.sjf4j:sjf4j-core:{version}")
implementation("org.sjf4j:sjf4j-backend-jackson2:{version}")
```

Maven 配置、后端库版本及其他模块详见 [Installation](/docs/installation)。

## 后端选择 {#backend-selection}

**通过声明所需的 SJF4J 后端模块依赖来选择后端。** 例如，使用 Jackson 2 时引入 `sjf4j-backend-jackson2`。该模块会引入对应的原生库；仅在 Classpath 中存在 Jackson 本身，并不代表已安装 SJF4J Adapter。

- 未引入可选 JSON 后端模块：使用内置 Simple 后端。
- 只引入一个可选 JSON 后端模块：默认使用该后端。
- 引入多个可选 JSON 后端模块：显式指定后端，或采用默认优先级。

只有同时存在多个可用的内置可选 JSON 后端时，才需要考虑它们之间的优先级：

Jackson 3 → Jackson 2 → Gson → Fastjson2 → JSON-P

Runtime 通过 `ServiceLoader` 发现已安装的 Provider，并针对每种格式选择优先级最高的可用 Provider。自定义 Provider 可定义自己的优先级。没有可用的可选 Provider 时，JSON 使用 Simple 作为回退。`Backend.AUTO` 在编译期按照内置顺序从已安装的 Adapter 中选择。

### 选择 Runtime 后端 {#select-a-runtime-backend}

只引入一个可选 JSON 后端模块时，无须额外配置。引入多个后端模块时，不同 Sjf4j 实例可以显式使用不同 Provider：

```java
Sjf4j jackson = Sjf4j.builder()
        .jsonProvider(new Jackson2BinderProvider())
        .build();

Sjf4j gson = Sjf4j.builder()
        .jsonProvider(new GsonBinderProvider())
        .build();

String json = jackson.toJsonString(user);
User restored = gson.fromJson(json, User.class);
```

两者都遵循 SJF4J Binding 规则。一个实例上的 Provider 不会改变其他实例或 `Sjf4j.global()`。

即使已安装可选 Adapter，也可以显式选择 Simple：

```java
Sjf4j simple = Sjf4j.builder()
        .jsonProvider(BinderProvider.of(
                org.sjf4j.binding.Format.JSON, 0, SimpleJsonBinder::new))
        .build();
```

### 选择 Compiled 后端 {#select-a-compiled-backend}

将所需的后端模块加入编译类路径。默认的 `Backend.AUTO` 在该格式只有一个可用的可选后端时直接选择它；存在多个候选后端时才按内置优先级选择，不考虑自定义 Runtime Provider。使用多个 Adapter 或注入原生配置时，可显式指定后端：

```java
@CompiledBinder(backend = Backend.JACKSON2)
interface UserJson {
    @Read User read(String json);
}
```

生成实现所使用的后端是固定的。改变 Runtime Classpath 或默认 Provider 不会改变该选择。运行时仍需有所选 Adapter 及原生库。

### 查看已选择的后端 {#inspect-the-selected-backend}

```java
Sjf4j sjf = new Sjf4j();
System.out.println(sjf.jsonBinder().getClass().getName());

for (BinderProvider provider : BinderFactory.providers(
        org.sjf4j.binding.Format.JSON)) {
    System.out.println(provider.getClass().getName()
            + ": available=" + provider.isAvailable()
            + ", priority=" + provider.priority());
}
```

`BinderFactory.providers(format)` 列出发现的 Provider，包括不可用的 Provider。Simple 是内置回退后端，不属于 ServiceLoader Provider。Provider 发现与自动选择只进行一次。缺少可选库可能导致 Provider 不可用；配置及链接错误不会被视为静默切换到其他后端的请求。

对于 Compiled Binding，可通过生成的 `_Impl` 类查看所选后端。参阅 [Compiled APIs](/docs/compiled)。

## 后端配置 {#backend-configuration}

原生配置与 SJF4J Binding 配置相互独立。原生 Parser/Generator 选项控制文档的读写方式（例如接受的 JSON 语法与输出格式）；SJF4J 控制属性绑定、null 输出、数字精度与值格式。

### 原生配置入口 {#native-configuration-entry-points}

| 后端 | Provider Factory | 原生配置 |
| --- | --- | --- |
| Jackson 3 | `Jackson3BinderProvider.of(factory)` | Jackson 3 JsonFactory |
| Jackson 2 | `Jackson2BinderProvider.of(factory)` | Jackson 2 JsonFactory |
| Gson | `GsonBinderProvider.of(gson)` | Gson |
| Fastjson2 | `Fastjson2BinderProvider.of(readerContext, writerContext)` | JSONReader.Context、JSONWriter.Context |
| JSON-P | `JsonpBinderProvider.of(provider)` | JsonProvider |
| SnakeYAML | `SnakeBinderProvider.of(loaderOptions, dumperOptions)` | LoaderOptions、DumperOptions |

例如，启用 Jackson 2 的注释支持，同时独立配置 null Object 成员省略：

```java
JsonFactory factory = new JsonFactory()
        .enable(JsonParser.Feature.ALLOW_COMMENTS);

Sjf4j sjf = Sjf4j.builder()
        .jsonProvider(Jackson2BinderProvider.of(factory))
        .includeNulls(false)
        .build();
```

应在构造 SJF4J 实例前配置原生对象。部分 Adapter 会原地调整传入的原生对象，以保持 SJF4J 的 Streaming 与资源所有权契约。原生对象映射器的自定义 Serializer、Deserializer 与 Module 不会自动成为 SJF4J Binding 扩展。

### 配置 Compiled 后端 {#configure-a-compiled-backend}

创建生成的 Binder 时传入匹配的后端 Binder，后端必须与编译期选择一致：

```java
@CompiledBinder(backend = Backend.JACKSON2, includeNulls = false)
public interface UserJson {
    @Read User read(String json);
    @Write String write(User user);
}

UserJson binder = CompiledInstances.create(
        UserJson.class, sjf.jsonBinder());
```

传入的 Binder 提供原生 Parser/Generator 配置。生成接口决定 includeNulls 与 exactNumbers 等 Compiled Binding 选项，不继承 Runtime 实例的 NodeConfig。参阅 [Binding 配置](/docs/binding#configuration)。

## 数据格式 {#data-formats}

| 格式 | Runtime | Compiled | 文档模型 |
| --- | --- | --- | --- |
| JSON | 支持 | 支持 | 兼容 JSON 的值 |
| YAML | 需要 YAML Provider | SnakeYAML | 使用 YAML 表达兼容 JSON 的值 |
| Properties | 内置 | 不支持 | Object 根节点及字符串叶子值 |

### JSON {#json}

无须可选后端即可使用 JSON。内置后端的 JSON 字节输入与输出使用 UTF-8。由外部管理字符编码时，使用 String 或 Reader/Writer。数据流所有权及类型化 Binding 参阅 [Binding](/docs/binding)。

### YAML {#yaml}

安装 `sjf4j-backend-snake` 即可读写 YAML。没有 YAML Provider 的 Runtime 在调用 YAML 操作时会失败。

```java
Sjf4j sjf = new Sjf4j();

Object config = sjf.fromYaml(
        "server:\n  host: localhost\n  port: 8080\n");

String json = sjf.toJsonString(config);
String yaml = sjf.toYamlString(config);
```

同一个结构模型可以序列化为 JSON 或 YAML。SnakeYAML Binding 支持兼容 JSON 的 Mapping、Sequence 与标量，而不是任意 YAML 对象图：

- Mapping 的 Key 必须是字符串。如果 Key 或标量会被解析为数字、Boolean 或非 JSON Tag，应使用引号。
- 不支持 Anchor、Alias 与非 JSON 兼容 Tag。
- 对象绑定不会保留文档排版、注释或 YAML 对象图的引用标识。

编译期 YAML Binding 使用 `@CompiledBinder(format = Format.YAML, backend = Backend.SNAKE)`，其中 Format 来自 Binding 注解包。参阅 [Binding](/docs/binding#bind-yaml)。

### Java Properties {#java-properties}

Properties 是对象图的扁平字符串表示，无须额外后端依赖。

```java
Properties properties = new Properties();
properties.setProperty("server.port", "8080");
properties.setProperty("tags[0]", "dev");
properties.setProperty("tags[1]", "test");

JsonObject config = (JsonObject) sjf.fromProperties(properties);
String port = config.getJsonObject("server").getString("port");
Properties flattened = sjf.toProperties(config);
```

嵌套名称使用点号，数组元素使用非负下标，包含字面量点号或方括号的名称可以使用 `['a.b']` 等带引号的方括号语法。

Properties 无法保留所有 JSON 信息。根节点必须是 Object；读取标量叶子值时得到字符串，写出时将其字符串化。null Object 成员与空容器被省略；null 或空数组元素、稀疏下标及标量/容器路径冲突会被拒绝。Properties 并非无损交换格式，需要保留节点类型以及 null 与空容器区别时，请使用 JSON 或 YAML。

类型化读取与可选的 `PropertiesBinder` 定制属于 Runtime 能力。参阅 [Binding](/docs/binding#java-properties)。

## 自定义格式与流式处理 {#custom-formats-and-streaming}

SJF4J 将**结构化数据绑定**与底层解析器、写入器分离。后端实现 `StreamingParser` 和 `StreamingGenerator` 契约；SJF4J 则负责对受支持的 OBNT 模型进行绑定。本节面向后端实现者，普通应用只需选择和配置后端。

```mermaid
flowchart TD
    A["JSON / YAML / ..."] --> B["Streaming backends"]
    B --> C["Runtime Binding"]
    B --> D["Compiled Binding"]
    C --> E["Java object models"]
    D --> E
```

### Gson 示例 {#example-gson}

Gson 通过 `JsonReader` 和 `JsonWriter` 提供流式 API。SJF4J 的适配器将这些操作转换为自己的流式契约。下列方法直接来自 Gson 适配器（省略其他必要方法）：

```java
// GsonParser extends StreamingParser
@Override
public void readObjectStart() throws IOException {
    reader.beginObject();
}

@Override
public String readString() throws IOException {
    return nextIfNull() ? null : reader.nextString();
}

// GsonGenerator extends StreamingGenerator
@Override
public void writeObjectStart() throws IOException {
    writer.beginObject();
}

@Override
public void writeStringValue(String value) throws IOException {
    writer.value(value);
}
```

`GsonBinder` 使用 Gson 原生 Reader 和 Writer 创建这些适配器。`GsonBinderProvider` 通过 `ServiceLoader` 暴露 Binder，因此应用可以继续使用通用 `Sjf4j` API，无须编写 Gson 专用的数据绑定代码。

| 层次 | Gson 实现 | 职责 |
| --- | --- | --- |
| 原生流式接口 | `JsonReader` / `JsonWriter` | 读写 JSON token |
| SJF4J 流式接口 | `GsonParser` / `GsonGenerator` | 转换流式操作 |
| 绑定层 | `GsonBinder` | 创建 Parser 和 Generator 适配器 |
| 发现机制 | `GsonBinderProvider` | 注册后端，供选择时使用 |

### 添加后端 {#adding-a-backend}

接入新的流式库或数据格式时：

1. **适配数据流。** 继承 `StreamingParser` 与 `StreamingGenerator`，将原生 Reader/Writer 映射到 SJF4J 的对象、数组、成员名、标量与 null 操作。遵守这些类定义的 token 消费契约。
2. **创建 Binder。** 继承 `Binder<Parser, Generator>`，实现 `createParser(Reader)` 与 `createGenerator(Writer)`。按需添加原生字节流实现；基类提供默认的流和字符串辅助方法。
3. **提供 Provider。** 实现 `BinderProvider`，声明 `Format`、选择优先级 `priority()` 和 `create(NodeConfig)`，并将传入的配置交给 Binder。
4. **注册并测试。** 在 `META-INF/services/org.sjf4j.binding.BinderProvider` 中注册 Provider，测试往返转换、null、嵌套值、异常处理及数据流所有权。

例如，为 `MyJsonBinder` 定义一个 JSON Provider：

```java
public final class MyJsonProvider implements BinderProvider {
    @Override public Format format() { return Format.JSON; }
    @Override public int priority() { return 350; }
    @Override public Binder<?, ?> create(NodeConfig config) {
        return new MyJsonBinder(config);
    }
}
```

服务描述文件中填写 Provider 的完整类名：

```text
# src/main/resources/META-INF/services/org.sjf4j.binding.BinderProvider
com.example.MyJsonProvider
```

`priority()` 仅影响通过 `BinderFactory` 进行的 Runtime 自动选择：优先级高者胜出，同一格式出现可用 Provider 的优先级冲突时会报错。使用 `Sjf4j.builder().jsonProvider(...)` 显式指定 Provider，或使用 Compiled 后端时，该优先级不生效。

可以使用 `Format.JSON`、`Format.YAML` 或 `Format.of("com.example:toml")` 这样的自定义标识。自定义格式可通过 `BinderFactory` 解析；`Sjf4j` 门面提供内置 JSON、YAML 和 Properties 的入口。例如，安装自定义格式的 Provider 后：

```java
Binder<?, ?> toml = BinderFactory
        .provider(org.sjf4j.binding.Format.of("com.example:toml"))
        .create(NodeConfig.DEFAULT);

User user = (User) toml.readNode(input, User.class);
String output = toml.writeNodeAsString(user);
```

Provider 必须实现相应格式；仅定义 Format 标识不会增加解析或写入支持。

### Compiled 后端支持 {#compiled-backend-support}

自定义 `BinderProvider` 可以用于 **Runtime Binding**，但不会自动得到 `@CompiledBinder` 支持。目前Compiled 后端在 SJF4J 注解处理器中注册。

要为新后端添加Compiled 支持，可以从 [`Backend`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-core/src/main/java/org/sjf4j/annotation/binding/Backend.java) 和 [`BackendCatalog`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-processor/src/main/java/org/sjf4j/processor/binding/BackendCatalog.java) 开始，再根据需要修改 [`ReadEmitter`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-processor/src/main/java/org/sjf4j/processor/binding/ReadEmitter.java) 与 [`WriteEmitter`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-processor/src/main/java/org/sjf4j/processor/binding/WriteEmitter.java) 的代码生成，并补充生成代码及往返测试。

**欢迎贡献。** 可以提交 [GitHub Issue](https://github.com/sjf4j-projects/sjf4j/issues) 讨论集成方案，或直接提交 Pull Request。

如果需要直接操作第三方库**已有的内存节点树**，应使用 [External Nodes](/docs/external-nodes)，而不是扩展流式后端。完整实现可以参考 [GsonBinder](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/binding/GsonBinder.java) 和 [GsonParser](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/binding/GsonParser.java)。

**API 参考（最新发布版本）：** [BinderFactory](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/BinderFactory.html) · [BinderProvider](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/BinderProvider.html) · [StreamingParser](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/StreamingParser.html) · [StreamingGenerator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/StreamingGenerator.html)
