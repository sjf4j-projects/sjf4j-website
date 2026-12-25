---
title: "数据绑定"
description: "通过 Runtime API 或 Compiled API 读写 JSON、YAML 和 Java Properties，使用多种后端并扩展 Java 对象绑定能力。"
translationSourceSha: "e6f5b51df2995797deff8da63b4b4394edae6c7f"
---

# 数据绑定 {#binding}

SJF4J 使用同一套 Java 对象模型读写 **JSON、YAML 和 Java Properties**。可以直接绑定 POJO、Record、集合及 JSON 风格节点，无须构建中间 JSON 树。

目标类型或配置在运行时确定时，使用 **Runtime Binding**；对于稳定的声明类型，使用 **Compiled Binding** 生成专用读写代码。

## Runtime Binding {#runtime-binding}

### 基本用法 {#basic-usage}

使用 `Sjf4j`，以同一套 Java 模型读写不同格式：

```java
public class User {
    public String name;
    public int age;
}

Sjf4j sjf = new Sjf4j();

User user = sjf.fromJson("{\"name\":\"Alice\",\"age\":30}", User.class);
String json = sjf.toJsonString(user);
String yaml = sjf.toYamlString(user);
User fromYaml = sjf.fromYaml(yaml, User.class);
Properties props = sjf.toProperties(user);

User restored = sjf.fromProperties(props, User.class);
```

普通 POJO 不需要继承基类或添加注解。JSON 和 Properties 有内置实现，YAML 需要 SnakeYAML 后端。`Sjf4j.global()` 返回共享默认实例，`Sjf4j.builder()` 用于独立配置。

### JSON 与 YAML {#json-and-yaml}

类型化读取方法接受 Class 或 `TypeReference`。如果事先不知道数据结构，可以省略目标类型。

```java
Object data = sjf.fromJson("{\"name\":\"Alice\",\"age\":30}");
JsonObject object = sjf.fromJson("{\"name\":\"Alice\"}", JsonObject.class);

User fromYaml = sjf.fromYaml("""
        name: Alice
        age: 30
        """, User.class);
String yaml = sjf.toYamlString(fromYaml);
```

JSON 和 YAML 使用相同的属性及值绑定规则。格式决定传输表示，而不是 Java 属性的选择方式。输入输出形式参阅 [Stream Binding](#stream-binding)。

### Java Properties {#java-properties}

Properties 使用扁平的字符串键和值表示对象。嵌套属性使用点号，Array 元素使用索引。

```java
Properties props = new Properties();
props.setProperty("server.host", "localhost");
props.setProperty("server.port", "8080");
props.setProperty("tags[0]", "dev");
props.setProperty("tags[1]", "test");

JsonObject config = (JsonObject) sjf.fromProperties(props);
String host = config.getJsonObject("server").getString("host");
String port = config.getJsonObject("server").getString("port");

Properties flattened = sjf.toProperties(config);
// server.host=localhost, server.port=8080, tags[0]=dev, tags[1]=test
```

非类型化 Properties 读取产生字符串叶子，即使原值为数字或布尔值；类型化读取再将结构转换为声明的 Java 模型。名称中包含字面点号或方括号时可以使用引号，例如 `['a.b']`。

Properties 不是无损的 JSON 表示：根必须为 Object，null Object 成员及空容器会被省略，null 或空 Array 元素无法表示。稀疏索引及冲突路径会抛出 `BindingException`。Properties 仅支持 Runtime Binding。

## 泛型与容器 {#generic-types-and-streams}

非泛型目标使用 `Class<T>`，Runtime 泛型目标使用 `TypeReference<T>` 保留类型参数：

```java
List<User> users = sjf.fromJson(
        "[{\"name\":\"Alice\",\"age\":30}]",
        new TypeReference<List<User>>() {});

Map<String, User> byId = sjf.fromJson(
        "{\"u1\":{\"name\":\"Alice\",\"age\":30}}",
        new TypeReference<Map<String, User>>() {});

User[] array = sjf.fromJson(
        "[{\"name\":\"Alice\"}]", User[].class);

Object raw = sjf.fromJson("{\"names\":[\"Alice\",\"Bob\"]}");
```

非类型化读取使用默认结构模型（Map、List、标量和 null）。类型化读取递归绑定声明的元素或值类型；仅使用 `List.class` 不会构造 User 元素。

| Java 模型 | 绑定行为 |
| --- | --- |
| `Map<String,T>` | JSON Object，值绑定为 T |
| `List<T>`、`Set<T>`、Java 数组 | JSON Array，元素绑定为 T 或数组元素类型 |
| `JsonObject`、`JsonArray` | 显式 JSON 风格容器 |
| POJO、Record | 声明的 Java 属性 |
| JOJO（`JsonObject` 子类型） | 声明属性和可选的动态成员 |
| JAJO（`JsonArray` 子类型） | Runtime Binding，可限制元素类型 |
| Enum、逻辑值 | 标量或 Codec 定义的表示 |

使用受支持且可构造的集合类型以及字符串 Map 键。Set 遵循 Java 集合语义，而非有序 List 语义。通用对象模型参阅 [Modeling (OBNT)](/docs/modeling)。

### 嵌套泛型类型 {#nested-generic-types}

泛型参数会递归解析，包括泛型 POJO 属性。

```java
public class Page<T> {
    public List<T> items;
    public int total;
}

Page<User> page = sjf.fromJson(
        "{\"items\":[{\"name\":\"Alice\"}],\"total\":1}",
        new TypeReference<Page<User>>() {});
// page.items.get(0) is a User
```

对于事先不知道结构的数据，使用 `Object` 或显式 JSON 容器。

## Java 对象绑定 {#object-binding}

### 属性发现 {#property-rules}

`@NodeObject` 默认使用原始名称和 `PropertyStrategy.BEAN_FIELD`，优先选择 JavaBean 访问器，缺失时使用字段。读取 JSON 需要可写属性或 Creator 参数，写入 JSON 则使用可读属性。两个方向可以暴露不同的成员。

| `PropertyStrategy` | 属性发现策略 |
| --- | --- |
| `BEAN_ONLY` | 仅 JavaBean 属性 |
| `FIELD_ONLY` | 仅字段属性 |
| `BEAN_FIELD`（默认） | JavaBean 优先，字段补充 |
| `FIELD_BEAN` | 字段优先，JavaBean 补充 |

```java
@NodeObject(propertyStrategy = PropertyStrategy.FIELD_ONLY)
public class FieldAccount {
    public String name;
}
```

普通 POJO 会跳过未声明的输入成员。

### 只读和只写属性 {#read-only-and-write-only-properties}

只有 Getter 的属性可用于序列化，只有 Setter 的属性可用于反序列化。本例使用 `BEAN_ONLY`，因此字段不会提供备用访问方式。

```java
@NodeObject(propertyStrategy = PropertyStrategy.BEAN_ONLY)
public class Access {
    private String secret;

    public String getStatus() {
        return "active";
    }

    public void setSecret(String secret) {
        this.secret = secret;
    }
}

Access access = sjf.fromJson(
        "{\"status\":\"inactive\",\"secret\":\"token\"}", Access.class);
String json = sjf.toJsonString(access); // {"status":"active"}
```

输入中的 `status` 没有 Setter 或 Creator 参数，因此被忽略。`secret` 会传入 Setter，但不会被序列化。继承的公开字段和 JavaBean 访问器也参与属性发现；静态成员不是实例属性。

### 命名与别名 {#naming-and-aliases}

`@NodeObject(naming = ...)` 修改类型的默认 JSON 命名规则。`@NodeProperty` 可以覆盖主名称并指定额外的输入名称。

```java
@NodeObject(naming = NamingStrategy.SNAKE_CASE)
public class Account {
    @NodeProperty(value = "id", aliases = {"account_id"})
    public String accountId;

    public String displayName;
}

Account account = sjf.fromJson(
        "{\"account_id\":\"a1\",\"display_name\":\"Alice\"}", Account.class);
// account.accountId = "a1"
// sjf.toJsonString(account) uses "id" and "display_name"
```

显式属性名称优先于命名策略。别名仅用于读取，不会额外写出。

### 忽略属性 {#ignoring-properties}

`@NodeIgnore` 将指定属性来源排除在属性发现之外。

```java
public class LoginCredentials {
    public String user;

    @NodeIgnore
    public String internalToken;
}
```

| 注解位置 | 效果 |
| --- | --- |
| 字段 | 排除该字段来源 |
| Getter | 不通过该 Getter 读取 Java 属性 |
| Setter | 不通过该 Setter 写入 Java 属性 |
| 类型 | 排除引用该类型的属性 |

忽略 Getter 或 Setter 不一定会移除整个属性：其他符合条件的访问器或字段仍可能被选中。具体可选来源由 PropertyStrategy 决定。

例如，排除 Getter 并保留 Setter，使输入可以提供值，但不会通过该 Getter 写出：

```java
@NodeObject(propertyStrategy = PropertyStrategy.BEAN_ONLY)
public class Credentials {
    private String token;

    @NodeIgnore
    public String getToken() {
        return token;
    }

    public void setToken(String token) {
        this.token = token;
    }
}

Credentials credentials = sjf.fromJson(
        "{\"token\":\"secret\"}", Credentials.class);
String json = sjf.toJsonString(credentials); // {}
```

如果某个类型的属性不应参与绑定，可以在类型上使用 `@NodeIgnore`。

### 构造器与工厂方法 {#constructors-and-factories}

使用 `@NodeCreator` 指定构造器或静态工厂方法，替代默认的无参构造过程，尤其适合不可变模型。

```java
public class Product {
    public final String id;
    public final int quantity;

    @NodeCreator
    public Product(@NodeProperty("id") String id,
                   @NodeProperty("quantity") int quantity) {
        this.id = id;
        this.quantity = quantity;
    }
}

Product product = sjf.fromJson(
        "{\"id\":\"p1\",\"quantity\":2}", Product.class);
```

静态工厂方法还可以执行校验或规范化：

```java
public class ProductCode {
    public final String code;

    private ProductCode(String code) {
        this.code = code;
    }

    @NodeCreator
    public static ProductCode of(@NodeProperty("code") String code) {
        if (code == null || code.isEmpty()) {
            throw new IllegalArgumentException("code is required");
        }
        return new ProductCode(code);
    }
}

ProductCode code = sjf.fromJson("{\"code\":\"P1\"}", ProductCode.class);
```

每个类型最多只能显式指定一个 Creator。工厂方法必须为静态方法，并返回兼容的实例。参数按输入名称或别名匹配；建议使用 `@NodeProperty`，避免依赖编译保留的参数名称（Runtime 若依赖参数名发现，应使用 `-parameters` 编译）。输入成员顺序不必与参数顺序相同。Creator 参数优先于普通属性赋值，其他可写属性可以单独填充。

```java
Product missingQuantity = sjf.fromJson("{\"id\":\"p2\"}", Product.class);
// missingQuantity.quantity = 0

Product reordered = sjf.fromJson(
        "{\"quantity\":3,\"id\":\"p3\"}", Product.class);
// reordered.id = "p3", reordered.quantity = 3
```

缺失的 Creator 引用参数为 null，缺失的基本类型参数使用 Java 默认值。同一个 Creator 参数不允许重复赋值。

Java Record 根据其组件值构造实例：

```java
public record Point(int x, int y) {}

Point point = sjf.fromJson("{\"x\":3,\"y\":4}", Point.class);
```

Record 需要支持该特性的 Java 版本。即使类型没有可用于反序列化的 Creator，也可能通过可读属性完成序列化。

### 动态属性 {#dynamic-properties}

JOJO 可以同时保留声明属性和未声明的输入成员：

```java
public class Profile extends JsonObject {
    public String name;
}

Profile profile = sjf.fromJson(
        "{\"name\":\"Alice\",\"active\":true}", Profile.class);

String name = profile.name;
Boolean active = profile.getBoolean("active");
profile.put("verified", true);

String json = sjf.toJsonString(profile);
```

声明成员仍然是类型化属性。`active` 和 `verified` 等额外成员为动态成员；声明的只读属性不会因为无法赋值而变成动态成员。

```java
@NodeObject(readDynamic = false, writeDynamic = false)
public class FixedProfile extends JsonObject {
    public String name;
}
```

两个配置默认均为 `true`。`readDynamic = false` 跳过未声明的输入成员，`writeDynamic = false` 在序列化时省略动态成员，但不会删除对象中的成员。两项配置彼此独立。

### 类型化 JSON Array {#typed-json-arrays}

对于专用数组类型，Runtime Binding 支持 JAJO：

```java
public class Labels extends JsonArray {
    @Override
    public Class<?> elementClass() {
        return String.class;
    }
}

Labels labels = sjf.fromJson("[\"java\",\"json\"]", Labels.class);
```

## Null 处理 {#null-handling}

缺失的 Object 成员与显式 JSON null 是不同的输入。

```java
public class Settings {
    public String theme = "light";
    public int retries = 3;
    public Integer timeout = 30;
}

Settings missing = sjf.fromJson("{}", Settings.class);
// theme = "light", retries = 3, timeout = 30

Settings explicit = sjf.fromJson(
        "{\"theme\":null,\"timeout\":null}", Settings.class);
// theme = null, retries = 3, timeout = null
```

| 读取情况 | 行为 |
| --- | --- |
| 缺失普通可写属性 | 保留初始化值 |
| 普通引用类型属性显式为 null | 赋值为 Java null |
| Runtime Optional 属性显式为 null | 对应的 empty Optional |
| 基本类型属性显式为 null | 直接基本类型读取器不接受 |
| 缺失 Creator 参数 | 基本类型使用 Java 默认值，引用类型为 null |
| 普通引用类型目标的根 null | 返回 Java null |
| Runtime Optional 目标的根 null | 对应的 empty Optional |

不要依赖其他 Creator 或 fallback 路径对基本类型 null 的转换行为；可为 null 的值应使用包装类型。Binding 不会自动强制必填属性，需要时可使用 Creator 校验或 [Validation](/docs/validating) 表达必填、非 null 等约束。

显式 null 并不表示保留字段初始值。对于不可为 null 的基本类型，不应传入 JSON null：

```java
Settings invalid = sjf.fromJson("{\"retries\":null}", Settings.class);
// BindingException for the primitive property
```

如果 null 有业务含义，请使用包装类型；如果需要业务默认值，可以在构造器或 Setter 中处理。

### Optional Types {#optional-types}

Runtime Binding 支持所有 [Optional 类型](/docs/modeling#optional)。按内部值读写；显式 JSON/YAML null 读取为 empty Optional（嵌套时最外层为空）。缺失属性保留初始值，缺失 Creator 参数仍为 Java null。空包装的 Object 成员遵循 `includeNulls`，Array 位置保持不变。Java Properties 省略空成员，不支持空的 Array 元素。

### 写入 null {#writing-nulls}

默认写出值为 null 的 Object 成员。Runtime Binding 在 `Sjf4j` 实例级别配置：

```java
Sjf4j compact = Sjf4j.builder().includeNulls(false).build();
String json = compact.toJsonString(explicit);
// Null theme and timeout members are omitted; retries remains 3.
```

## 数值精度 {#numeric-precision}

默认情况下，动态的小数及指数形式数值通常读取为浮点数。启用 `exactNumbers` 后，当目标为 `Object`、`Number` 或非类型化容器成员时，将这些数值保留为 `BigDecimal`。

```java
Sjf4j exact = Sjf4j.builder().exactNumbers(true).build();

Number value = exact.fromJson("0.123456789123456789", Number.class);
// BigDecimal("0.123456789123456789")

BigDecimal typed = sjf.fromJson("0.123456789123456789", BigDecimal.class);
```

整数仍使用后端的整数类型。`double`、`long`、`BigDecimal` 等显式数值目标类型不受该配置影响。已知的十进制字段可直接使用 `BigDecimal`；当未知或嵌套数值也必须保留十进制精度时，启用 exactNumbers。

## 多态绑定 {#polymorphic-binding}

`@OneOf` 在读取多态值时选择具体子类型，支持按判别信息或 JSON 类型选择。可在基类型上声明，使该类型的读取都具备多态能力，也可在字段或 Creator 参数上声明，针对特定位置选择子类型。

### 按判别字段选择 {#discriminator-key}

通过当前 JSON Object 中的属性选择子类型：

```java
@OneOf(discriminatorKey = "type", cases = {
    @OneOfCase(type = Login.class, when = {"login", "sign-in"}),
    @OneOfCase(type = Logout.class, when = "logout")
})
public abstract class Event {
    public String type;
}

public class Login extends Event {
    public String user;
}

public class Logout extends Event {
    public String reason;
}

Event event = sjf.fromJson("{\"type\":\"login\",\"user\":\"Alice\"}", Event.class);
// event is a Login
```

一个 Case 可以接受多个判别值：`login` 和 `sign-in` 都选择 `Login`。判别字段使用 JSON 成员名称，不一定是 Java 字段名。它不必出现在输入对象首位。SJF4J 不会在写入时自动插入判别字段；需要往返绑定时，将它建模为可读属性。

### 按判别路径选择 {#discriminator-path}

判别信息嵌套在对象内部时，使用 `discriminatorPath`。JSONPath 相对于待选择的值求值：

```java
public class Envelope {
    @OneOf(discriminatorPath = "$.meta.kind", cases = {
        @OneOfCase(type = Login.class, when = "login"),
        @OneOfCase(type = Logout.class, when = "logout")
    })
    public Event payload;
}

Envelope envelope = sjf.fromJson("""
        {
          "payload": {"meta": {"kind": "login"}, "user": "Alice"}
        }
        """, Envelope.class);
// envelope.payload is a Login
```

### 按父对象判别字段选择 {#parent-discriminator}

在属性级别声明 OneOf 时，使用 `Scope.PARENT`，从同级属性而非当前值内部选择子类型：

```java
public class Message {
    public String kind;

    @OneOf(scope = OneOf.Scope.PARENT, discriminatorKey = "kind", cases = {
        @OneOfCase(type = Login.class, when = "login"),
        @OneOfCase(type = Logout.class, when = "logout")
    })
    public Event payload;
}

Message message = sjf.fromJson(
        "{\"kind\":\"login\",\"payload\":{\"user\":\"Alice\"}}", Message.class);
// message.payload is a Login
```

将同级判别字段声明为可读属性。它可以位于多态属性之前或之后。每个类型最多支持一个 PARENT OneOf 字段及一个判别字段；Creator 参数及 Creator 绑定字段不支持 PARENT。

### 按 JSON 类型选择 {#json-type}

不提供判别字段时，可根据 `JsonType`（JSON 形态）选择。每个子类型必须对应不同的 JSON 形态：

```java
public class ValueHolder {
    @OneOf(cases = {
        @OneOfCase(type = String.class),
        @OneOfCase(type = Integer.class)
    })
    public Object value;
}

ValueHolder text = sjf.fromJson("{\"value\":\"hello\"}", ValueHolder.class);
ValueHolder number = sjf.fromJson("{\"value\":42}", ValueHolder.class);
// text.value is a String; number.value is an Integer
```

字段判别与路径判别互斥；路径判别要求 `CURRENT` 作用域。不支持 `ROOT`。被选中的子类型不能再次声明类型级 OneOf，也不能包含直接的 PARENT OneOf 属性；但支持嵌套 CURRENT OneOf 属性（包括集合元素）。

### 未匹配值与限制 {#unmatched-values-and-restrictions}

按 JSON 类型选择区分的是 JSON 形态，而非 Java 数值宽度：`Integer` 和 `Long` 都表示 JSON number，不能作为两个不同的 JSON 类型 Case。如果多个候选都是 Object 形态，应使用判别信息选择。

默认情况下，缺失或无法识别的判别值以及未匹配的 JSON 类型会抛出 `BindingException`。如需将未匹配输入视为缺失值，选择 `RETURN_NULL`：

```java
public class OptionalValue {
    @OneOf(onNoMatch = OneOf.OnNoMatch.RETURN_NULL, cases = {
        @OneOfCase(type = String.class),
        @OneOfCase(type = Integer.class)
    })
    public Object value;
}

OptionalValue result = sjf.fromJson(
        "{\"value\":true}", OptionalValue.class);
// result.value == null
```

显式 JSON null 直接读取为 Java null，不进行子类型选择。`RETURN_NULL` 是选择策略，不会忽略匹配到子类型后发生的绑定错误。

写入时，实际 Java 类型决定序列化的属性。读取的候选类型不会限制实际可写入的类型。进行往返绑定时，应确保判别信息出现在预期位置。路径判别需要模型保留对应的嵌套数据，PARENT 判别字段则属于包含对象。

## ValueCodec {#value-codecs}

SJF4J 内置 `UUID`、`URI`、`Instant`、`LocalDate` 等常用类型的 ValueCodec。使用 `@NodeProperty` 自定义值的表示：

```java
class EventRecord {
    @NodeProperty(valueFormat = "epochMillis")
    public Instant timestamp;

    @NodeProperty(valuePattern = "dd/MM/yyyy")
    public LocalDate date;
}
```

`valuePattern` 优先于 `valueFormat`，适用于支持 Pattern 的 Codec。要为没有显式属性格式或 Pattern 的某个类型设置 Runtime 默认格式，可配置实例：

```java
Sjf4j timestamps = Sjf4j.builder()
        .valueFormat(Instant.class, "epochMillis")
        .build();

Instant time = timestamps.fromJson("0", Instant.class);
// Instant.EPOCH

String raw = timestamps.toJsonString(time); // 0
```

使用 `@NodeValue` 或自定义 `ValueCodec<V, R>` 定义业务值类型。Runtime Codec 在应用启动时注册。格式选择和自定义 Codec 示例参阅 [Value Codecs](/docs/value-codecs)。

## 流式绑定 {#stream-binding}

每次 Binding 操作处理一个结构化文档。处理文件或网络内容时，可以直接读写流，无须生成中间 String 或字节数组。

```java
User loaded;
try (InputStream input = Files.newInputStream(Paths.get("user.json"))) {
    loaded = sjf.fromJson(input, User.class);
}

try (OutputStream output = Files.newOutputStream(Paths.get("user-copy.json"))) {
    sjf.toJson(output, loaded);
}
```

| 格式 | Runtime 输入 | Runtime 输出 |
| --- | --- | --- |
| JSON | String、byte[]、Reader、InputStream | String、byte[]、Writer、OutputStream |
| YAML | String、Reader | String、byte[]、Writer |
| Properties | Properties | Properties |

调用方提供的流及 Reader/Writer 由调用方负责关闭。Binding 会完成文档写入，并按后端要求 flush；可通过 try-with-resources 管理资源。字节流默认使用 UTF-8，除非后端覆盖相应工厂方法。JSON/YAML 绑定失败及 I/O 错误以非受检 `BindingException` 报告。应用代码自行打开或关闭文件仍可能抛出 `IOException`。

### 选择性绑定 {#selective-binding}

绑定不必从文档根节点开始。借助 [Streaming Navigation](/zh/docs/navigating#selective-binding)，SJF4J 可以将选中的 JSON 或 YAML 子树直接绑定为 Java 类型，无须反序列化文档的其余部分。

这使得大型数据载荷可以按需反序列化，而无须为整个文档定义 Java 模型。

例如，只将响应中的 `$.data.user` 绑定为 `User`：

```java
@CompiledNavigator(backend = Backend.JACKSON2)
interface PayloadNavigator {
    @GetByPath("$.data.user")
    User user(@Input String json);
}
```

```java
PayloadNavigator navigator = CompiledInstances.create(PayloadNavigator.class);
User user = navigator.user(
        "{\"status\":200,\"data\":{\"user\":{\"name\":\"Alice\",\"age\":30}}}");
```

只需要定义 `User` 模型，无须为 `status` 或 `data` 定义 Java 属性或包装类型。

### Wire Values

如果某个值已经序列化，可以使用 `WireValue` 在绑定过程中保留其不透明表示。SJF4J 写出时无需先将其转换为 OBNT 节点。

```java
public class Event {
    public String type;
    public WireValue payload;
}

Event event = new Event();
event.type = "user.created";
event.payload = new WireValue("{\"id\":123,\"name\":\"Alice\"}");

String json = sjf.toJsonString(event);
```

Payload 会作为一个值写出，而不是经过转义的字符串。例如 JSON 输出中的对应部分为：

```json
{
  "type": "user.created",
  "payload": {"id": 123, "name": "Alice"}
}
```

`WireValue` 接受序列化文本或 UTF-8 字节，不会解析或校验内容。调用方必须提供目标格式下完整且有效的值。字节数组不会被复制，使用期间不得修改。

`WireValue` 可通过支持原始值写入的后端输出不透明的序列化内容。目前只有 Simple 支持读取；后端不支持相应操作时会明确报错。

### 绑定异常 {#binding-errors}

输入语法无效、JSON 形态不兼容、对象构造失败或流式 I/O 失败均属于绑定错误。调用方需要报告或处理绑定失败时，可以捕获 `BindingException`：

```java
try {
    sjf.fromJson("{\"age\":{}}", User.class);
} catch (BindingException e) {
    System.err.println(e.getMessage());
}
```

绑定异常在可用时包含路径信息。业务约束应单独进行校验，不应将反序列化成功视为校验通过。

## 后端配置 {#configuration}

### 选择后端 {#backends-and-streaming}

SJF4J 的绑定语义独立于底层 JSON/YAML 库。后端提供流式 Parser 和 Generator，Java 对象绑定行为由 SJF4J 负责。

支持的第三方库、后端选择规则及[完整的后端扩展指南](/docs/backends#adding-a-backend)，参阅 [Backends & Formats](/docs/backends)。

### 配置 Runtime 后端 {#configure-a-runtime-backend}

使用 `Sjf4j.builder().jsonProvider(...)` 或 `yamlProvider(...)` 独立配置原生 Parser 和 Generator 与 SJF4J Binding 选项。`Sjf4j.builder(existing)` 保留已有实例的 Provider 及配置，并允许按需调整。这不会修改 `Sjf4j.global()`。

Provider Factory 与配置示例参阅 [Backend Configuration](/docs/backends#backend-configuration)。

## 绑定兼容性 {#binding-compatibility}

**SJF4J 有自己的绑定契约。** 即使使用第三方库的流式后端，也不是 Jackson Databind 或其他对象映射器的直接替代品。

对于已有模型，SJF4J 识别有限范围的第三方注解：

| 注解 | 支持的含义 |
| --- | --- |
| Jackson `@JsonProperty` | 属性主名称 |
| Jackson `@JsonAlias` | 额外输入名称 |
| Jackson `@JsonCreator` | 构造器或静态工厂 |
| Fastjson2 `@JSONField(name = ...)` | 属性主名称 |

Jackson 2 和 Jackson 3 使用共享的 `com.fasterxml.jackson.annotation` 包。Fastjson2 的别名（`alternateNames`）及 `@JSONCreator` 也可在 Runtime 中识别；如需通用声明，使用 `@NodeProperty(aliases = ...)` 和 `@NodeCreator`。新模型优先使用 SJF4J 注解，显式声明的 SJF4J 属性名称和别名优先。

其他注解（如 `@JsonIgnore`、`@JsonInclude`、`@JsonTypeInfo`）、`ObjectMapper` 模块及自定义 Jackson 序列化器不会被应用。替换已有 Mapper 之前，需要检查属性命名、null 处理、多态、值格式及序列化往返结果。

## Compiled Binding {#compiled-binding}

`@CompiledBinder` 在注解处理阶段生成 Java 实现。配置方式参阅 [Installation](/docs/installation)。

### 定义 Binder {#define-a-binder}

```java
@CompiledBinder
public interface UserBinder {
    @Read User read(String json);
    @Read User readBytes(byte[] json);
    @Read User readReader(Reader input);
    @Read User readStream(InputStream input);
    @Read List<User> readList(String json);

    @Write String write(User user);
    @Write byte[] writeBytes(User user);
    @Write void writeWriter(User user, Writer output);
    @Write void writeStream(User user, OutputStream output);
}
```

每个抽象绑定方法必须声明且仅声明 `@Read` 或 `@Write` 之一。

| 操作 | 方法签名 |
| --- | --- |
| 读取 | 一个输入参数，返回类型不能为 void |
| 写入文本或字节 | 一个值参数，返回 `String` 或 `byte[]` |
| 写入流 | 第一个参数为值，第二个参数为 `Writer` 或 `OutputStream`，返回 `void` |

读取输入支持 `String`、`byte[]`、`Reader` 和 `InputStream`。

### 使用生成的实现 {#use-the-generated-implementation}

```java
UserBinder binder = CompiledInstances.create(UserBinder.class);

User user = binder.read("{\"name\":\"Alice\",\"age\":30}");
byte[] bytes = binder.writeBytes(user);
```

生成类名为 `UserBinder_Impl`。创建后即可复用。格式、后端及绑定策略在接口级别固定：

| 注解属性 | 默认值 | 用途 |
| --- | --- | --- |
| `format` | `Format.JSON` | JSON 或 YAML |
| `backend` | `Backend.AUTO` | 编译期选择后端 |
| `includeNulls` | `true` | 写入值为 null 的 Object 成员 |
| `exactNumbers` | `false` | 读取时保留动态数值的小数及指数精度 |

对于 JSON，引入所需的 `sjf4j-backend-*` 模块。只有一个可选 JSON Adapter 时，`Backend.AUTO` 在编译期选择该后端；没有时使用 Simple。存在多个 Adapter 时，可以显式指定后端，或采用[默认优先级](/docs/backends#backend-selection)。使用 YAML 时，引入 `sjf4j-backend-snake` 并使用 `@CompiledBinder(format = Format.YAML, backend = Backend.SNAKE)`。Java Properties 仅支持 Runtime Binding。

### 绑定 YAML {#bind-yaml}

其他格式使用独立的接口：

```java
@CompiledBinder(format = Format.YAML)
public interface UserYaml {
    @Read User read(String yaml);
    @Write String write(User user);
}

UserYaml yamlBinder = CompiledInstances.create(UserYaml.class);
User user = yamlBinder.read("""
        name: Alice
        age: 30
        """);
String yaml = yamlBinder.write(user);
```

Runtime 和 Compiled Binding 使用相同的对象注解。无效的静态声明可能在注解处理阶段被拒绝。生成方法可以在需要时使用 Runtime 支持；通用执行规则及扩展契约参阅 [Compiled APIs](/docs/compiled#compilation-limits-and-fallback)。

### 类型与访问限制 {#compiled-type-constraints}

方法签名可以使用具体泛型类型，例如 `@Read Page<User> readPage(String json);`。Binder 接口本身不能是泛型接口；继承的抽象方法必须解析为具体类型。JAJO 目前不支持直接声明为 Compiled Binder 的读写类型，普通 `JsonArray` 则支持。

生成代码会直接访问选中的属性和 Creator，因此这些成员必须能够被生成的 Java 代码访问；不能假定 Runtime 的反射访问能力在 Compiled 中同样可用。

### 绑定选项 {#compiled-binding-options}

在 Binder 接口上配置 null 写入策略：

```java
@CompiledBinder(includeNulls = false)
public interface CompactBinder {
    @Write String write(Settings settings);
}
```

该策略作用于 Object 成员，包括 Map 条目与动态成员，而不影响根 null 或 Array 中的 null 元素。`@Write` 是标记注解；不同 Binder 接口可以声明不同策略。

在 Binder 接口上启用精确动态数值读取：

```java
@CompiledBinder(exactNumbers = true)
public interface ExactBinder {
    @Read Object read(String json);
    @Read Map<String, Number> readMap(String json);
}
```

Compiled 注解控制所有读取路径（包括 Runtime fallback），不受注入后端的 NodeConfig 影响。两种 API 的默认值均为 `false`。精确十进制解析可能增加内存分配及解析成本。

### 自定义 ValueCodec {#compiled-value-codecs}

Compiled Binder 可以直接在接口上声明 Codec 字段，也可以从父接口继承。这些声明仅作用于当前接口；Runtime fallback 使用 Runtime 注册的扩展。

### Compiled OneOf 用法 {#compiled-oneof-support}

相同的模型可以用于 Compiled Binder：

```java
@CompiledBinder
public interface EventBinder {
    @Read Event read(String json);
    @Read Envelope readEnvelope(String json);
    @Read Message readMessage(String json);
    @Read ValueHolder readValue(String json);
    @Write String write(Event event);
}

EventBinder events = CompiledInstances.create(EventBinder.class);
Event event = events.read("{\"type\":\"login\",\"user\":\"Alice\"}");
String json = events.write(event);
```

不需要后端专属声明。重复判别值、不兼容的候选类型等无效静态声明会导致编译错误。多态值或包含它的对象可能使用 Runtime 支持；扩展作用域及 fallback 参阅 [Compiled APIs](/docs/compiled#compilation-limits-and-fallback)。

### 配置 Compiled 后端 {#configure-a-compiled-backend}

向 `CompiledInstances.create(type, backendBinder)` 传入匹配的具体后端 Binder，即可定制原生 Parser 和 Generator 配置。`includeNulls`、`exactNumbers` 等 Compiled 选项仍由接口注解确定。参阅 [Compiled 后端配置示例](/docs/backends#configure-a-compiled-backend)。

## 性能 {#performance}

Compiled Binding 针对具体类型生成专用 Java 代码，以减少 Runtime 元数据查找和通用分派开销。实际性能取决于后端、对象模型与工作负载。

测试结果及方法参阅 [Binding on the JVM](/docs/benchmarks#data-binding-on-the-jvm) 和 [Binding on GraalVM Native Image](/docs/benchmarks#binding-on-graalvm-native-image)。

**API 参考（最新发布版本）：** [Sjf4j](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/Sjf4j.html) · [@CompiledBinder](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/binding/CompiledBinder.html) · [WireValue](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/WireValue.html) · [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html)
