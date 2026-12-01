---
title: "数据校验"
description: "通过 Runtime 和 Compiled API 使用 JSON Schema 直接校验 Java 对象，管理 SchemaPlan 与本地 Schema 资源。"
translationSourceSha: "d0047f2c0ac10c188c79d274c11e50015195173d"
---

# 数据校验 {#validating}

SJF4J 使用 **JSON Schema** 直接校验 Java 对象，无须序列化或构建中间 JSON 树。动态选择 Schema 或需要详细结果时使用 **Runtime Validation**；对于稳定 Schema 和声明的 Java 类型，使用 **Compiled Validation**。添加 `sjf4j-schema`，Compiled Validation 还需在注解处理器路径添加 `sjf4j-processor`。参阅 [Installation](/docs/installation)。

## Runtime Validation {#runtime-validation}

### 校验 Java 对象 {#getting-started}

解析 Schema，构建可复用的 `SchemaPlan`，然后校验普通 Java 对象。例如，将以下 Schema 保存为 `src/main/resources/schemas/user.json`，供后续注解和 Compiled 示例使用：

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "User",
  "description": "A user record",
  "type": "object",
  "properties": {
    "name": { "type": "string", "minLength": 1 },
    "age": { "type": "integer", "minimum": 0 }
  },
  "required": ["name"]
}
```

```java
public class User {
    public String name;
    public int age;
}

// schemaJson contains the JSON Schema above.
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate();

User user = new User();
user.name = "Alice";
user.age = 18;

boolean valid = plan.isValid(user); // true
ValidationResult result = plan.validate(user);
plan.requireValid(user);
```

Plan 构建一次后即可复用，用于校验后续实例。输入是数据的 Java 表示，而非 JSON 文本；需要时先使用 `Sjf4j.fromJson()` 解析文本。

## 校验结果 {#validation-results}

### 布尔值与异常校验 {#boolean-and-throwing-validation}

按需要选择返回形式：

| API | 默认行为 |
| --- | --- |
| `isValid(value)` | Fail-fast 布尔值检查，不收集错误 |
| `validate(value)` | 在 ValidationResult 中收集断言错误 |
| `requireValid(value)` | Fail-fast 检查，失败时抛出 ValidationException |

简单条件判断使用 `isValid()`，必须拒绝非法输入时使用 `requireValid()`，需要向调用方报告详细错误时使用 `validate()`。

```java
user.name = "";
try {
    plan.requireValid(user);
} catch (ValidationException e) {
    ValidationResult failure = e.getResult();
    System.out.println(failure.getLastError());
}
```

### 错误与注解 {#errors-and-annotations}

`ValidationResult` 分别保存断言错误与 Schema 注解。错误详情包括失败关键字、输入位置与 Schema 位置：

```java
user.name = "";
user.age = -1;
ValidationResult errors = plan.validate(user);

for (ValidationResult.Detail error : errors.getErrors()) {
    System.out.println(error.getKeyword() + ": "
            + error.getInstancePs().rootedPointerExpr()
            + " - " + error.getMessage());
    System.out.println(error.getAbsoluteKeywordLocation());
}
```

| 结果访问方法 | 含义 |
| --- | --- |
| `isValid()` | 整体校验结果 |
| `count()` | 保留的错误数量 |
| `getErrors()` / `getLastError()` | 错误列表 / 最后一个错误或 null |
| `getAnnotations()` | 收集的 Schema 注解 |

每条详情还提供 `getKeywordPs()`（Schema 关键字 Pointer）、`getSchemaUri()`（资源 URI）及 `getAbsoluteKeywordLocation()`（可用时的绝对关键字位置）。错误位置定位实际断言，而不只是根文档。

注解收集需要显式启用，可用于获取 `title`、`description`、`default` 和 `examples` 等元数据，与断言错误分开处理：

```java
user.name = "Alice";
user.age = 18;

ValidationOptions annotations = ValidationOptions.builder()
        .collectAnnotations(true)
        .build();

ValidationResult annotated = plan.validate(user, annotations);
for (ValidationResult.Detail detail : annotated.getAnnotations()) {
    System.out.println(detail.getKeyword() + ": " + detail.getAnnotation());
}
```

注解用于描述实例或 Schema；`default` 不会填充缺失字段。校验不会修改输入对象图，但校验调用的 Getter 与自定义扩展仍可能产生副作用。

## 校验 Java 模型 {#validating-java-models}

同一 Plan 可以校验 POJO、Record、Map、List、JSON 风格节点以及受支持的 [External Nodes](/docs/external-nodes)。使用 [Modeling](/docs/modeling) 定义的 JSON 属性名称。

```java
Map<String, Object> data = new HashMap<>();
data.put("name", "Alice");
data.put("age", 18);
boolean mapValid = plan.isValid(data); // true

JsonObject object = JsonObject.of("name", "Alice", "age", 18);
boolean objectValid = plan.isValid(object); // true
```

### 成员存在性与 null {#presence-and-null}

缺失的 Object 成员与显式 null 成员含义不同。`required` 检查成员存在性，而不是成员值的类型：

```java
SchemaPlan presence = JsonSchema.fromJson(
        "{\"type\":\"object\",\"required\":[\"name\"]}").formulate();

presence.isValid(new JsonObject());             // false
presence.isValid(JsonObject.of("name", null));  // true
plan.isValid(JsonObject.of("name", null));      // false: name must be a string
plan.isValid(null);                             // false: root must be an object
```

POJO 的可读声明属性即使 Java 值为 null 也仍然存在。如果需要判断原始输入是否确实包含某成员，应在绑定为 POJO 前校验解析后的 Map 或 JsonObject。仅 Object 关键字本身不会拒绝非 Object 实例；根必须为 Object 时，应添加 `type: object`。

### 逻辑值与数值精度 {#logical-values-and-numeric-precision}

Value Codec 将标量原始表示提供给 Schema 断言，包括属性指定的格式。例如编码为字符串的日期可使用字符串 Schema 检查。逻辑值即使通过 Codec 编码为 Map 或 List，也仍是原子值；Object 和 Array 关键字不会遍历其编码。如需校验编码后的结构，应单独校验原始结构。

```java
SchemaPlan decimal = JsonSchema.fromJson(
        "{\"type\":\"number\",\"multipleOf\":0.01}").formulate();

decimal.isValid(new BigDecimal("12.34")); // true
decimal.isValid(new BigDecimal("12.345")); // false

Sjf4j exact = Sjf4j.builder().exactNumbers(true).build();
Object number = exact.fromJson("12.34");
decimal.isValid(number); // true
```

Schema JSON 自动使用精确数值解析。对于输入 JSON，如果十进制精度重要，使用 `exactNumbers(true)` 或显式 `BigDecimal` 目标。校验无法恢复传入 Java 对象前已经丢失的精度。参阅 [Binding](/docs/binding#numeric-precision)。

## Schema 规划 {#schema-planning}

Schema 解析与规划是不同操作。`JsonSchema` 是解析后的 Schema 模型；`SchemaPlan` 是已解析引用并准备好断言的可执行校验计划。

```java
JsonSchema schema = JsonSchema.fromJson(schemaJson);
SchemaPlan plan = schema.formulate();

// Reuse plan for each input.
boolean valid = plan.isValid(user);

SchemaPlan acceptAll = JsonSchema.fromJson("true").formulate();
SchemaPlan rejectAll = JsonSchema.fromJson("false").formulate();
```

Boolean Schema 接受或拒绝所有实例。使用 `JsonSchema.fromJson(Reader)` 从字符流解析，或使用 `JsonSchema.fromNode(node)` 接收已经解析的 Schema 表示：

```java
JsonSchema fileSchema;
try (Reader reader = Files.newBufferedReader(Paths.get("schemas/user.json"))) {
    fileSchema = JsonSchema.fromJson(reader);
}

JsonSchema objectSchema = JsonSchema.fromNode(
        JsonObject.of("type", "string", "minLength", 1));
```

独立的 `formulate()` 无须绝对 `$id`。使用 `formulate(registry)` 提供引用目录与规划配置。它不会将新构建的 Plan 发布到该 Registry；应保留返回的 Plan，或使用下文 Registry API 共享缓存 Plan。规划或索引后的 Schema 模型不得修改。无效 Schema 定义与无法解析的引用属于配置错误，而不是实例断言失败。

## Schema 管理 {#schema-management}

### Schema 方言 {#schema-dialects}

Runtime 和 Compiled Validation 支持以下标准方言：

| 方言 | `SchemaDialect` | 典型差异 |
| --- | --- | --- |
| Draft 2020-12 | `DRAFT_2020_12` | `prefixItems`、`$dynamicRef` |
| Draft 2019-09 | `DRAFT_2019_09` | `$recursiveRef`、`unevaluatedProperties` |
| Draft 7 | `DRAFT_07` | 元组 `items` / `additionalItems`、`dependencies` |

在文档中声明 `$schema` 以选择方言。未声明时，Runtime 使用 2020-12 或 Registry 配置的默认方言，Compiled Validation 默认使用 2020-12。

```java
SchemaRegistry draft7 = new SchemaRegistry(SchemaDialect.DRAFT_07);
SchemaPlan legacy = JsonSchema.fromJson(
        "{\"type\":\"string\"}").formulate(draft7);

SchemaDialect dialect = legacy.dialect(); // DRAFT_07
```

标准 Meta-Schema 在本地可用。如果规划需要自定义 `$schema` URI 的 Vocabulary，该 URI 必须可解析；不能假设任意 URI 会自动识别为某种方言。若要显式使用 Meta-Schema 校验 Schema 文档，可以解析标准 Meta-Schema，再将 Schema 文档作为数据校验：

```java
SchemaPlan meta = GlobalSchemas.resolve(
        URI.create("https://json-schema.org/draft/2020-12/schema"));
Object document = Sjf4j.builder().exactNumbers(true).build().fromJson(schemaJson);
meta.requireValid(document);
```

### Schema Registry {#schema-registry}

使用 `SchemaRegistry` 按绝对 URI 管理相关 Schema 资源并复用其 Plan。注册根 Schema 会立即规划，索引根 Schema 则使其可供后续解析。相互引用的文档应全部索引后再请求 Plan。

```java
SchemaRegistry registry = new SchemaRegistry();

URI commonUri = URI.create("https://example.org/common.json");
URI userUri = URI.create("https://example.org/user.json");

registry.index(commonUri, JsonSchema.fromJson(
        "{\"$defs\":{\"name\":{\"type\":\"string\",\"minLength\":1}}}"));

JsonSchema userSchema = JsonSchema.fromJson(
        "{\"type\":\"object\",\"properties\":{\"name\":"
        + "{\"$ref\":\"common.json#/$defs/name\"}},\"required\":[\"name\"]}");

SchemaPlan users = registry.register(userUri, userSchema);
SchemaPlan reused = registry.resolve(userUri); // cached plan
SchemaPlan name = registry.resolve(URI.create(
        "https://example.org/common.json#/$defs/name"));

name.isValid("Alice"); // true
```

| API | 行为 |
| --- | --- |
| `index(schema)` / `index(uri, schema)` | 索引根资源；Object Schema 延迟规划 |
| `indexIfAbsent(uri, schema)` | 两个 URI 映射在局部 Registry 均不存在时才索引 |
| `register(schema)` / `register(uri, schema)` | 索引并返回缓存的根 Plan，需要时规划 |
| `resolve(uri)` | 查找资源或 Fragment，需要时规划已索引资源 |
| `schema.formulate(registry)` | 使用指定目录构建独立 Plan，不发布新规划的资源 |

索引 Object 文档需要绝对 Canonical URI 或 Retrieval URI。独立 Boolean Plan 无须 URI；索引 Boolean 资源时应提供 Retrieval URI。冲突的资源定义会被拒绝。`resolve()` 对未知资源返回 null，但已知资源中不存在的 Fragment 会抛出 `SchemaException`。并发校验或规划前初始化目录；不得修改或替换已索引模型。多资源注册不具备事务性。

### Schema Loader {#schema-loader}

`SchemaLoader.Local` 从 `classpath:` 或 `file:` URI 读取 UTF-8 Schema 文档。配置以 `/` 结尾的目录 Base URI；相对目录 URI 基于 JVM 工作目录解析。加载会解析整个文档，而非指定 Fragment，也不会索引。注册时应保留解析后的 Retrieval URI。

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("classpath:/schemas/"));

URI uri = loader.resolve(URI.create("user.json"));
JsonSchema loaded = loader.load(uri);
if (loaded == null) {
    throw new IllegalStateException("Missing schema: " + uri);
}
SchemaRegistry registry = new SchemaRegistry();
SchemaPlan plan = registry.register(uri, loaded);
```

对于多个相关文件，先加载并索引，再解析入口 Schema。无论文档声明自身绝对 `$id`，还是依赖 Retrieval URI，都可使用这一方式：

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("schemas/"));
SchemaRegistry registry = new SchemaRegistry();

for (String file : Arrays.asList("common.json", "user.json")) {
    URI uri = loader.resolve(URI.create(file));
    JsonSchema schema = loader.load(uri);
    if (schema == null) {
        throw new IllegalStateException("Missing schema: " + uri);
    }
    registry.index(uri, schema);
}

SchemaPlan plan = registry.resolve(loader.resolve(URI.create("user.json")));
```

对于目录树，可使用普通 Java 文件 API 枚举 JSON 文件，并采用同样的加载和索引流程。Loader 对缺失文档返回 null；不支持的 URI 协议及读取失败会报错。`SchemaRegistry` 不会为缺失引用自动调用 Loader。其他可信来源可实现 `SchemaLoader`；在规划前解析并索引依赖。

### 全局 Schema {#global-schemas}

使用 `GlobalSchemas` 管理应用共享 Schema，例如多个独立 Validator 共用的标识类型。内置 JSON Schema Meta-Schema 已包含在全局目录中。

```java
GlobalSchemas.index(JsonSchema.fromJson(
        "{\"$id\":\"https://example.org/shared/id\","
        + "\"type\":\"string\",\"minLength\":1}"));

SchemaPlan shared = GlobalSchemas.resolve(
        URI.create("https://example.org/shared/id"));

SchemaPlan local = JsonSchema.fromJson(
        "{\"$ref\":\"https://example.org/shared/id\"}").formulate();
local.isValid("A-42"); // true
```

局部引用解析优先使用局部 Registry 资源，再查找全局资源。全局 Plan 延迟规划并在 Registry 之间复用，使用自身默认规划配置；其静态引用只能指向全局资源。全局 Plan 不继承局部方言、正则引擎或资源限制配置。在应用启动阶段索引全局资源，应用特定定义或规划策略使用局部 Registry。不要全局注册经常变化或请求级定义。

## Schema 引用 {#schema-references}

### 局部引用 {#local-references}

使用 `$defs` 定义文档内部可复用的子 Schema，并通过带 JSON Pointer 或命名 Anchor 的 `$ref` 选择：

```json
{
  "$id": "https://example.org/order.json",
  "$defs": {
    "id": { "$anchor": "identifier", "type": "string", "minLength": 1 }
  },
  "type": "object",
  "properties": {
    "orderId": { "$ref": "#/$defs/id" },
    "customerId": { "$ref": "#identifier" }
  },
  "required": ["orderId", "customerId"]
}
```

两个引用选择同一个子 Schema。Draft 7 使用 `definitions` 定义可复用 Schema。支持递归引用及方言特定的动态引用。Fragment 目标必须是可识别的子 Schema，而非未知关键字下的任意数据。

### 外部引用 {#external-references}

Retrieval URI 表示文档加载或索引的位置。`$id` 设置 Canonical URI 及相对引用的 Base URI。相对 `$id` 基于 Retrieval URI 解析。嵌套 `$id` 引入具有独立引用基准的 Schema 资源。

```java
URI retrieval = URI.create("classpath:/schemas/common.json");
URI canonical = URI.create("https://example.org/common.json");

SchemaRegistry registry = new SchemaRegistry();
registry.index(retrieval, JsonSchema.fromJson(
        "{\"$id\":\"https://example.org/common.json\","
        + "\"type\":\"string\"}"));

SchemaPlan a = registry.resolve(retrieval);
SchemaPlan b = registry.resolve(canonical); // same resource
```

适当使用 Canonical ID 作为引用。`https://example.org/common.json` 等 URI 是资源标识；SJF4J 不会自动通过 HTTP 获取 Schema。应预先在该 URI 下加载被引用的文档。缺失资源或 Fragment 的引用会在规划时失败。

### 外部 Schema 映射 {#external-schema-mappings}

离线目录还可以用 JSON Object 表示：键为不含 Fragment 的绝对 Retrieval URI，值为 Object 或 Boolean Schema 文档。例如保存为 `src/main/resources/schemas/external.json`：

```json
{
  "https://example.org/common": { "type": "string", "minLength": 1 },
  "https://example.org/always": true
}
```

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("classpath:/schemas/"));
SchemaRegistry registry = new SchemaRegistry();

loader.loadExternalSchemas("", "external.json").forEach(registry::index);

SchemaPlan plan = JsonSchema.fromJson(
        "{\"$ref\":\"https://example.org/common\"}").formulate(registry);
```

使用 `SchemaLoader.parseExternalSchemas(json)` 直接解析内联映射。下文注解 API 使用相同映射格式。

## 校验配置 {#validation-options}

按每次校验调用配置执行行为。`ValidationOptions` 不可变且可以复用，不会改变 Schema 或 Registry。

```java
ValidationOptions options = ValidationOptions.builder()
        .failFast(false)
        .strictFormat(true)
        .collectAnnotations(false)
        .maxErrors(10)
        .build();

ValidationResult result = plan.validate(user, options);
boolean valid = plan.isValid(user, options);
plan.requireValid(user, options);
```

| 配置项 | Builder 默认值 | 效果 |
| --- | --- | --- |
| `failFast` | false | 断言失败后停止 |
| `strictFormat` | false | 执行受支持的 format 断言 |
| `collectAnnotations` | false | 收集 Schema 注解 |
| `maxEvaluations` | 0 | 限制求值工作量 |
| `maxEvaluationDepth` | 0 | 限制求值深度 |
| `maxErrors` | 0 | 限制收集的错误数 |

带 Options 的重载使用传入的 Fail-fast 设置，`isValid()` 和 `requireValid()` 也不例外。仅返回布尔值的校验不保留错误详情，也不使用 `maxErrors`。规划与执行限制参阅 [Security & Resource Limits](#security-resource-limits)。

### Format 断言 {#format-assertions}

对于普通 Schema，`SchemaPlan` 和 Compiled Validation 默认将 `format` 作为注解。如果字符串格式是必需约束，启用严格格式检查：

```java
SchemaPlan email = JsonSchema.fromJson(
        "{\"type\":\"string\",\"format\":\"email\"}").formulate();

email.isValid("not-an-email");       // true
email.isValid("not-an-email", true); // false
email.isValid("alice@example.org", true); // true
```

使用 2020-12 format-assertion Vocabulary 的 Schema 可独立于该配置要求格式断言。与 `SchemaPlan` 不同，`SchemaValidator` 默认启用严格格式检查。Format 检查不能替代显式类型约束。

## 注解式校验 {#annotation-based-validation}

### Schema 绑定 {#schema-binding}

如果 Schema 属于 Java 模型本身，在类型上使用 `@ValidJsonSchema`。`SchemaValidator` 解析并缓存 Plan，创建一次 Validator 后即可重复调用：

```java
@ValidJsonSchema(ref = "classpath:/schemas/user.json")
public class AnnotatedUser {
    public String name;
    public int age;
}

SchemaValidator validator = new SchemaValidator();
AnnotatedUser user = new AnnotatedUser();
user.name = "Alice";
user.age = 18;

ValidationResult result = validator.validate(user);
validator.requireValid(user);
```

小型 Schema 可直接内联。未指定 `value` 或 `ref` 时，默认目录为 `classpath:/json-schemas/`，依次查找 `ClassName.json` 和 `snake_case.json`。

```java
@ValidJsonSchema("{\"type\":\"object\",\"required\":[\"id\"]}")
public class Entity {
    public String id;
}

@ValidJsonSchema // json-schemas/Product.json or product.json
public class Product {
    public String name;
}
```

内联 `value` 优先于 `ref`。带注解的父类也会按父类到子类的顺序校验。该门面返回首个失败 Plan 的 Fail-fast 结果；null 根以及不存在适用类型注解的类型会直接通过。如果要约束根非 null 或聚合诊断信息，使用显式 `SchemaPlan`。

### 配置 Validator {#configure-a-validator}

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("classpath:/schemas/"));
SchemaRegistry registry = new SchemaRegistry();

SchemaValidator validator = new SchemaValidator(loader, registry, false);
SchemaPlan preloaded = validator.load("user.json");
```

提供自定义 Loader 可修改基础目录或 Schema 来源，Registry 用于提供引用及规划配置，最后一个布尔值控制严格格式检查。传入 null Registry 会创建新的 Registry。`load(ref)` 可在首次校验前解析并缓存 Plan；找不到指定本地 Schema 时返回 null。

### 注解外部 Schema {#annotation-external-schemas}

使用 `externalSchemas`（内联 JSON 映射）或 `externalSchemasRef`（映射文件）为单个注解提供外部文档。Runtime 和 Compiled 注解使用相同格式：

```java
@ValidJsonSchema(
        value = "{\"type\":\"object\",\"properties\":{\"id\":"
                + "{\"$ref\":\"https://example.org/common\"}}}",
        externalSchemas = "{\"https://example.org/common\":{\"type\":\"string\"}}")
public class Item {
    public String id;
}
```

```java
@ValidJsonSchema(
        ref = "classpath:/schemas/item.json",
        externalSchemasRef = "classpath:/schemas/external.json")
public class StoredItem {
    public String id;
}
```

将以下内容保存为 `src/main/resources/schemas/item.json`，引用前面示例的外部映射：

```json
{
  "type": "object",
  "properties": {
    "id": { "$ref": "https://example.org/common" }
  }
}
```

内联映射优先于映射文件。映射只属于单个 Schema 绑定，不属于全局目录；两个绑定可以在同一个 URI 下使用不同文档。Compiled Validation 的映射与引用文件必须在注解处理时可用，使用 fallback 时还需在运行时可用。

## Compiled Validation {#compiled-validation}

### 方法签名 {#method-signatures}

`@CompiledValidator` 在注解处理阶段生成 Java 校验代码。同一个 Schema 和 Java 模型可以用于布尔值检查或异常检查：

```java
@CompiledValidator
public interface UserValidator {
    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    boolean isValid(User user);

    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    void requireValid(User user, boolean strictFormat);
}

UserValidator validator = CompiledInstances.create(UserValidator.class);
boolean valid = validator.isValid(user);
validator.requireValid(user, true);
```

生成的实现为 `UserValidator_Impl`，创建后可复用。

| 返回类型 | 行为 |
| --- | --- |
| `boolean` | Fail-fast 布尔值检查 |
| `void` | 失败时抛出 ValidationException |
| `ValidationResult` | 通过 Runtime 收集诊断信息，要求 `fallback = true` |

每个抽象方法接受一个输入值，并可选接受第二个基本类型 `boolean strictFormat`。省略该参数时默认使用非严格格式模式。不支持其他参数及未解析的类型变量。与仅使用注解的 `SchemaValidator` 门面不同，null 根作为 JSON null 参与校验。

### 选择 Schema {#selecting-a-schema}

可在方法、值参数或声明的 Java 类型上选择 Schema。方法注解优先于参数注解，参数注解优先于类型注解。类型绑定包含带注解的父类。

```java
@CompiledValidator
public interface Checks {
    boolean validUser(AnnotatedUser user);

    boolean validName(
            @ValidJsonSchema("{\"type\":\"string\",\"minLength\":1}")
            String name);

    @ValidJsonSchema("{\"type\":\"integer\",\"minimum\":0}")
    boolean validAge(int age);
}
```

同样支持内联 Schema、URI 引用、文件命名约定及外部映射配置。将 Schema 文件作为构建输入跟踪：Schema 资源修改不一定自动触发 Java 注解处理，必要时执行 Clean Build。

### 支持的约束 {#supported-constraints}

常见 JSON Schema 能力可以针对受支持的 Java 模型生成直接校验代码：

| 能力 | 示例 |
| --- | --- |
| 类型与字面值 | Boolean Schema、`type`、标量 `enum` 和 `const` |
| 字符串与数值 | 长度、`pattern`、`format`、范围、`multipleOf` |
| Object | `properties`、`required`、`additionalProperties`、依赖约束 |
| Array | `items`、元组校验、`contains`、`uniqueItems`、长度约束 |
| 组合约束 | `allOf`、`anyOf`、`oneOf`、`not`、`if/then/else` |
| 引用 | 静态引用、Anchor 及受支持的递归/动态引用 |

能否直接编译取决于完整 Schema 和输入模型。某个关键字单独受支持，并不意味着任意组合都可以直接生成。例如复杂的跨 Schema `unevaluated*` 约束可能需要 Runtime 校验。

### 编译与回退 {#compilation-and-fallback}

`fallback = false` 为默认配置。不支持的直接校验会产生编译期诊断。当允许 Runtime 求值或需要完整错误详情时，设置 `fallback = true`：

```java
@CompiledValidator(fallback = true)
public interface UserDiagnostics {
    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    ValidationResult validate(User user);
}

UserDiagnostics diagnostics = CompiledInstances.create(UserDiagnostics.class);
ValidationResult result = diagnostics.validate(user);
```

方法需要 fallback 时，其完整校验使用 Runtime，而不是仅将单个约束交给 Runtime。即使启用 fallback，无效方法签名、缺失 Schema 资源及无效 Schema 声明仍会报错。Fallback 方法需要运行时访问引用资源；完全生成的校验方法无须再次加载 Schema 文档。编译边界参阅 [Compiled APIs](/docs/compiled) 和 [CompiledValidator 参考](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/compiled/compiled-validator.md)。

### 自定义扩展 {#custom-extensions}

Compiled Validator 自动发现接口及父接口中的 ValueCodec、ExternalNode 与 RegexEngine 字段。例如，使用字符串表示校验业务标识类型：

```java
public class OrderId {
    public final String value;

    public OrderId(String value) {
        this.value = value;
    }
}

@CompiledValidator
public interface OrderIdValidator {
    ValueCodec<OrderId, String> CODEC =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> id.value, OrderId::new);

    @ValidJsonSchema("{\"type\":\"string\",\"minLength\":1}")
    boolean isValid(OrderId id);
}

OrderIdValidator ids = CompiledInstances.create(OrderIdValidator.class);
ids.isValid(new OrderId("A-42")); // true
```

扩展字段也可以从共享接口继承。局部 Codec 和 Adapter 不会全局注册；需要 Runtime 解析时应单独注册。参阅 [Compiled APIs](/docs/compiled#extension-scope)、[Value Codecs](/docs/value-codecs) 和 [External Nodes](/docs/external-nodes)。正则引擎选择见下文。

## 安全与资源限制 {#security-resource-limits}

处理不可信的 Schema 或数据时，可以限制 Schema 规划和 Runtime 校验的资源消耗。规划与求值的数值限制默认为 `0`（不启用），正则 Guard 则默认开启。以下数值仅供参考。

### Schema 规划限制 {#schema-planning-limits}

```java
PlanningOptions planning = PlanningOptions.builder()
        .maxSchemas(10_000)
        .maxSchemaDepth(128)
        .build();

SchemaRegistry registry = new SchemaRegistry(planning);
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate(registry);
```

| 配置项 | 限制 |
| --- | --- |
| `maxSchemas` | 单次规划新建的 SchemaPlan 数量，已缓存的 Plan 不重复计数 |
| `maxSchemaDepth` | Schema 构建深度，包含根节点 |

超出任一限制时抛出 `SchemaException`。这些限制适用于规划阶段，而非 JSON 解析阶段。

### Runtime 校验限制 {#runtime-validation-limits}

```java
ValidationOptions options = ValidationOptions.builder()
        .maxEvaluations(100_000)
        .maxEvaluationDepth(128)
        .maxErrors(100)
        .build();

ValidationResult result = plan.validate(user, options);
```

| 配置项 | 限制 |
| --- | --- |
| `maxEvaluations` | 单次校验中 SchemaPlan 与关键字求值器的调用总次数 |
| `maxEvaluationDepth` | Schema 求值深度，包含根节点 |
| `maxErrors` | 达到指定的断言错误收集数量后停止校验；仅返回布尔值时不生效 |

求值预算耗尽时终止校验：`validate()` 返回失败结果，`isValid()` 返回 `false`，`requireValid()` 抛出 `ValidationException`。

这些配置适用于 Runtime `SchemaPlan` API，不直接作用于 Compiled 生成的校验代码。

## 正则安全 {#regex-safety}

Schema 的 `pattern` 和 `patternProperties` 默认使用 `Ecma262RegexEngine.DEFAULT`，包含 ECMA-262 兼容转换和 `RegexGuard.DEFAULT`。Guard 在转换与编译前检查原始表达式。

| 防护规则 | 默认策略 |
| --- | --- |
| 表达式长度 | 最多 4096 个 UTF-16 code units |
| 分组嵌套深度 | 最多 32 层 |
| 数字重复次数上限 | 最多 10000，包括 `{n}`、`{n,m}` 和 `{n,}` |
| 嵌套无界量词 | 拒绝嵌套无界量词，例如 `(a+)+` |
| 相邻无界量词 | 拒绝相同简单原子的相邻无界重复，例如 `.*.*` 或 `a*a+` |

拒绝表达式时抛出 `RegexRejectedException`，而非断言失败。正则在 Runtime 规划或生成类初始化时编译；默认 Engine 的正则还会在注解处理阶段检查。匹配时不增加 Guard 检查。

::: warning
Guard 是启发式防护，可能误拒绝安全表达式，也可能漏掉高开销表达式，不能完全防御 ReDoS，也不提供匹配时的执行预算。应另外限制输入大小，对不可信正则可考虑线性时间引擎。
:::

Guard 作用于 Schema 正则匹配关键字，不作用于 `format: regex` 的语法检查。

## 自定义正则引擎 {#custom-regex-engines}

| Engine | 正则语义 | 默认 Guard |
| --- | --- | --- |
| `RegexEngine.DEFAULT` | JDK | 开启 |
| `RegexEngine.JDK_ENGINE` | JDK | 关闭 |
| `Ecma262RegexEngine.DEFAULT` | 带 ECMA-262 兼容转换的 JDK | 开启 |
| `Ecma262RegexEngine.JDK_ENGINE` | 带 ECMA-262 兼容转换的 JDK | 关闭 |

ECMA-262 适配层处理部分空白字符、控制字符转义和 Unicode 属性别名，并非完整实现。自定义 Engine 接收原始表达式，不会隐式转换或附加 Guard。

非法或不支持的表达式及 flags 必须抛出 `RegexCompileException`（保留原始异常），Schema 将其包装为 `SchemaException`。安全拒绝使用 `RegexRejectedException`；非预期错误不得转换为编译异常。

对于 Runtime 校验，在 Registry 中配置 Engine：

```java
import org.sjf4j.schema.Ecma262RegexEngine;
import org.sjf4j.schema.PlanningOptions;
import org.sjf4j.schema.SchemaRegistry;

PlanningOptions planning = PlanningOptions.builder()
        .regexEngine(Ecma262RegexEngine.JDK_ENGINE)
        .build();
SchemaRegistry registry = new SchemaRegistry(planning);
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate(registry);
```

对于 CompiledValidator，在接口或父接口中声明一个静态 Engine 字段。该 Engine 同样适用于 Runtime fallback 和在该 Validator 环境中规划的引用 Schema：

```java
@CompiledValidator
public interface RegexValidator {
    RegexEngine ENGINE = Ecma262RegexEngine.JDK_ENGINE;

    @ValidJsonSchema("{\"pattern\":\"^[a-z]+$\"}")
    boolean valid(String value);
}
```

无 Guard 的 JDK Engine 仅用于可信正则。可通过 `guardedBy(RegexGuard.DEFAULT)` 附加默认 Guard，或传入自定义 `RegexGuard`，拒绝时必须抛出 `RegexRejectedException`。

**示例：RE2/J。** [RE2/J](https://github.com/google/re2j) 提供线性时间的正则匹配。在应用中添加依赖：

```kotlin
implementation("com.google.re2j:re2j:1.8")
```

```java
import com.google.re2j.Pattern;
import com.google.re2j.PatternSyntaxException;
import org.sjf4j.exception.RegexCompileException;
import org.sjf4j.regex.Regex;
import org.sjf4j.regex.RegexEngine;

/** Example adapter for RE2/J's regex dialect; not a complete ECMA-262 engine. */
public final class Re2jRegexEngine implements RegexEngine {

    @Override
    public Regex create(String expression, int flags) {
        int translated = translateFlags(flags);
        final Pattern pattern;
        try {
            pattern = Pattern.compile(expression, translated);
        } catch (PatternSyntaxException e) {
            throw new RegexCompileException(e.getMessage(), e);
        }
        return new Regex() {
            @Override
            public boolean matches(String input) {
                return pattern.matcher(input).matches();
            }

            @Override
            public boolean find(String input) {
                return pattern.matcher(input).find();
            }
        };
    }

    private static int translateFlags(int flags) {
        int supported = java.util.regex.Pattern.CASE_INSENSITIVE
                | java.util.regex.Pattern.MULTILINE | java.util.regex.Pattern.DOTALL;
        if ((flags & ~supported) != 0) {
            throw new RegexCompileException("Unsupported regex flags: " + (flags & ~supported));
        }
        int translated = 0;
        if ((flags & java.util.regex.Pattern.CASE_INSENSITIVE) != 0)
            translated |= Pattern.CASE_INSENSITIVE;
        if ((flags & java.util.regex.Pattern.MULTILINE) != 0)
            translated |= Pattern.MULTILINE;
        if ((flags & java.util.regex.Pattern.DOTALL) != 0)
            translated |= Pattern.DOTALL;
        return translated;
    }
}
```

上述配置可直接使用 `new Re2jRegexEngine()`。适配器转换 `CASE_INSENSITIVE`、`MULTILINE` 和 `DOTALL`，拒绝其他 flags。RE2/J 不支持反向引用和 lookaround，语义不同于 JDK 和 ECMA-262；不支持的语法不会回退到 JDK。

完整的 [RE2/J 适配器](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-testbench/src/test/java/org/sjf4j/testbench/regex/Re2jRegexEngine.java) 和[集成测试](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-testbench/src/test/java/org/sjf4j/testbench/regex/Re2jRegexEngineTest.java) 位于 Testbench。RE2/J 不是 SJF4J 的生产依赖。

## 标准兼容性与性能 {#compliance-and-performance}

SJF4J 支持 JSON Schema **Draft 2020-12、2019-09 和 7**。兼容性通过[官方 JSON Schema Test Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite) 测试；独立对比资源包括 [Bowtie](https://bowtie.report/) 和 [Creek Service](https://www.creekservice.org/json-schema-validation-comparison/)。

Runtime 校验直接作用于 Java 对象；Compiled 校验可针对稳定 Schema 生成专用实现。性能取决于 Schema 与输入对象表示。数据和测试方法参阅 [JSON Schema Validation Benchmarks](/docs/benchmarks#json-schema-validation) 及[完整测试报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-benchmark.md)。

**API 参考（最新发布版本）：** [JsonSchema](https://javadoc.io/doc/org.sjf4j/sjf4j-schema/latest/org/sjf4j/schema/JsonSchema.html) · [SchemaPlan](https://javadoc.io/doc/org.sjf4j/sjf4j-schema/latest/org/sjf4j/schema/SchemaPlan.html) · [@CompiledValidator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/CompiledValidator.html) · [@ValidJsonSchema](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/ValidJsonSchema.html)
