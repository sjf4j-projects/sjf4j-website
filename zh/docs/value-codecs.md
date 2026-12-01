---
title: "Value Codecs"
description: "定义业务值类型、使用内置 Codec、选择格式并扩展 SJF4J 值转换。"
translationSourceSha: "861c271169ec55db5bdab2924efe80396773bbc9"
---

# Value Codecs {#value-codecs}

ValueCodec 在业务值与兼容 JSON 的 Raw 表示之间转换。在 [OBNT](/docs/modeling) 中，业务值是一个逻辑 Value Node，而不是属性可以独立遍历的 POJO。受支持的 Binding、Mapping、Navigation 与 Validation 操作共享 Codec 契约。

以下常见 Java 类型无须自行声明或注册 Codec。内置类型默认编码为 JSON 字符串，部分时间戳类型还支持数字表示。

```java
Sjf4j sjf = new Sjf4j();

Instant instant = Instant.parse("2026-01-02T03:04:05Z");
String json = sjf.toJsonString(instant);
// "2026-01-02T03:04:05Z"

Instant restored = sjf.fromJson(json, Instant.class);
UUID id = sjf.fromJson("\"123e4567-e89b-12d3-a456-426614174000\"", UUID.class);
```

完整清单参阅文末的[内置 Codec](#built-in-codecs)。

## 基于注解的值类型 {#annotation-based-value-types}

对于可自行修改的类型，优先使用 `@NodeValue` 与转换方法，无须注册。类型不可修改、需要多个命名编码或希望将转换逻辑与类型分离时，使用 Codec 字段。

```java
@NodeValue
public final class UserId {
    public final String value;

    @RawToValue
    public UserId(String value) {
        this.value = value;
    }

    @ValueToRaw
    public String toRaw() {
        return value;
    }
}

Sjf4j sjf = new Sjf4j();
UserId id = sjf.fromJson("\"U-42\"", UserId.class);
String json = sjf.toJsonString(id); // "U-42"
```

| 注解 | 声明方式 |
| --- | --- |
| `@NodeValue` | 标注在值类型上 |
| `@ValueToRaw` | 非静态、无参编码方法，返回受支持的 Raw 类型 |
| `@RawToValue` | 单参数构造器或返回值类型的静态 Factory |
| `@ValueCopy` | 可选的非静态、无参复制方法，返回值类型 |

Decoder 参数类型与 Encoder 返回类型在基本类型装箱后必须一致。两个转换方向各有一个声明。转换只接受和返回非 null 值。复制行为参阅[可变值复制](#copying-mutable-values)。

## 自定义 ValueCodec {#custom-valuecodec}

### ValueCodec 接口 {#valuecodec-interface}

```java
public interface ValueCodec<V, R> {
    Class<V> valueClazz();
    Class<R> rawClazz();

    R valueToRaw(V value);
    V rawToValue(R raw);

    default V valueCopy(V value) {
        return value;
    }
}
```

`V` 是业务类型，`R` 是固定 Raw 表示。可以直接实现接口，或通过 `ValueCodec.SimpleValueCodec` 使用函数定义转换。不要将 String、Number、Map、List 等原生 OBNT 类型重新定义为 Codec 业务值。

### 声明 Codec {#declare-a-codec}

```java
public final class OrderId {
    public final String value;

    public OrderId(String value) {
        this.value = value;
    }
}

public interface AppCodecs {
    ValueCodec<OrderId, String> ORDER_ID =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> id.value, OrderId::new);
}
```

四个构造参数分别为业务值类、Raw 类、Encoder 与 Decoder。可选的第五个函数用于复制。通过共享接口可以在多个 Compiled API 与 Runtime 注册之间复用声明。对于 Compiled 发现，字段必须声明具体、非参数化的业务值类和 Raw 类参数，不使用 Wildcard 或 Raw ValueCodec 字段。

### Runtime 注册 {#runtime-registration}

```java
ValueRegistry.register(AppCodecs.ORDER_ID, "", false);

Sjf4j sjf = new Sjf4j();
OrderId id = sjf.fromJson("\"A-42\"", OrderId.class);
String json = sjf.toJsonString(id); // "A-42"
```

自定义 Codec 应在应用初始化时注册一次，在 SJF4J 分析值类型及包含该值的模型之前完成。Runtime Registry 全局共享；后续注册不会刷新已缓存的类型元数据。空字符串或 null 表示未命名格式。第三个参数 `forceDefault` 指定是否将新注册的格式设为默认。每种格式均应显式注册；接口字段上的注解不会自动完成 Runtime 注册。

已注册的 Codec 同时决定值如何参与其他 Runtime 操作：

```java
String raw = Nodes.toString(id); // "A-42"
OrderId restored = sjf.convert("A-42", OrderId.class);
```

Codec 查找优先精确类型注册，其次是注解值绑定，再其次是距离最近的已注册父类或接口。距离相同的匹配注册存在歧义。继承自父类型的 Codec 可以编码兼容子类型；解码到该子类型需要相应的值绑定。

### Compiled 使用方式 {#compiled-usage}

```java
@CompiledBinder
public interface OrderBinder extends AppCodecs {
    @Read OrderId read(String json);
    @Write String write(OrderId value);
}

OrderBinder binder = CompiledInstances.create(OrderBinder.class);
OrderId id = binder.read("\"A-42\"");
String json = binder.write(id); // "A-42"
```

可在 Compiled 接口中直接声明 Codec，也可如上继承共享接口。同一声明可用于受支持的 Compiled Mapping、JDBC Mapping、Navigation 与 Validation 操作。局部声明不进行全局注册；Runtime 类型解析使用 Runtime Registry。扩展作用域参阅 [Compiled APIs](/docs/compiled#extension-scope)，注解处理配置参阅 [Installation](/docs/installation)。

## 命名格式 {#named-formats}

### 同一值类型的多种表示 {#multiple-representations-for-one-value-type}

命名格式是同一 Java 值类型的另一种 Codec。不同格式可以使用相同 Raw 类型，也可以使用不同 JSON 形态。例如，为已有 OrderId Codec 增加带前缀的字符串表示：

```java
public interface PurchaseCodecs extends AppCodecs {
    @NodeValue(format = "prefixed")
    ValueCodec<OrderId, String> PREFIXED =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> "ord:" + id.value,
                    raw -> {
                        if (!raw.startsWith("ord:")) {
                            throw new IllegalArgumentException("Invalid order ID");
                        }
                        return new OrderId(raw.substring(4));
                    });
}

// In addition to registering ORDER_ID:
ValueRegistry.register(PurchaseCodecs.PREFIXED, "prefixed", false);
```

字段注解为 Compiled 发现指定格式名；Runtime 注册时显式提供名称。同一值类型及作用域内的格式名称必须唯一。不要在 Runtime 中将同一个 Codec 实例注册为多个格式。

### 选择默认格式 {#selecting-a-default-format}

| 作用域 | 默认选择 |
| --- | --- |
| Runtime | 首个注册的 Codec；后续注册可指定 `forceDefault = true` |
| Compiled | 未命名 Codec，或通过 `@NodeValue(defaultCodec = true)` 声明的命名 Codec；否则使用发现的某个命名格式 |

同一 Compiled 扩展作用域中，不允许同一值类型重复声明格式或声明多个显式默认值。命名默认 Codec 应是该类型唯一的默认声明。存在多个命名格式时应显式指定默认，而不要依赖发现顺序。

### 选择属性格式或 Runtime 格式 {#selecting-a-property-or-runtime-format}

```java
public class Purchase {
    public OrderId orderId;

    @NodeProperty(valueFormat = "prefixed")
    public OrderId externalId;
}

Purchase purchase = new Purchase();
purchase.orderId = new OrderId("A-42");
purchase.externalId = new OrderId("A-42");

Sjf4j sjf = new Sjf4j();
String json = sjf.toJsonString(purchase);
// {"orderId":"A-42","externalId":"ord:A-42"}

Sjf4j prefixed = Sjf4j.builder()
        .valueFormat(OrderId.class, "prefixed")
        .build();

String raw = prefixed.toJsonString(purchase.orderId); // "ord:A-42"
```

属性格式优先于 Runtime 实例的类型级格式。两者均未指定时，写出使用默认 Codec。显式属性格式为读写选择该 Codec。Compiled 接口使用自身声明的扩展及属性规则，而非继承 Runtime 实例的格式配置。Purchase 的 Compiled Binder 应继承 `PurchaseCodecs`，以使用两个声明。

### 读取不同 JSON 形态 {#reading-different-json-shapes}

同一类型可以接受多种 Raw JSON 形态。Instant 内置 ISO 字符串与数字毫秒时间戳两种输入：

```java
Sjf4j sjf = new Sjf4j();

Instant a = sjf.fromJson("\"1970-01-01T00:00:00Z\"", Instant.class);
Instant b = sjf.fromJson("0", Instant.class);
// a.equals(b) == true

String iso = sjf.toJsonString(b); // "1970-01-01T00:00:00Z"

Sjf4j epoch = Sjf4j.builder()
        .valueFormat(Instant.class, "epochMillis")
        .build();

String millis = epoch.toJsonString(a); // 0
```

读取时若没有显式属性格式或 Pattern，会根据输入 JSON 形态选择 Codec。在对应形态中，优先选择匹配的 Runtime 配置格式，其次是兼容的默认 Codec，最后使用该形态下首个可用 Codec。没有匹配形态时失败。因此 Runtime 实例格式是读取偏好，而非只允许一种输入形态的限制。写出则选择确定格式。多个 Codec 使用相同 Raw 形态时，不会在解码失败后逐一尝试；需要时应显式指定格式。

## 日期时间 Pattern {#date-and-time-patterns}

通过 `@NodeProperty(valuePattern = "...")` 自定义支持 Pattern 的 Codec 的文本表示。Pattern 遵循 Java DateTimeFormatter 规则。

```java
public class Event {
    @NodeProperty(valuePattern = "uuuu/MM/dd")
    public LocalDate date;

    @NodeProperty(valuePattern = "HH:mm:ss")
    public LocalTime time;
}

Sjf4j sjf = new Sjf4j();
Event event = sjf.fromJson(
        "{\"date\":\"2026/01/02\",\"time\":\"03:04:05\"}", Event.class);
String json = sjf.toJsonString(event);
// {"date":"2026/01/02","time":"03:04:05"}
```

Pattern 优先于 `valueFormat`，对默认 Codec 进行参数化，同时应用于读取和写出。内置支持范围参阅[内置 Codec](#built-in-codecs)，不应假设所有日期时间类型均支持。自定义 Codec 可实现 `PatternedValueCodec<V, R>` 及其 `withPattern(String)` 方法；同一 Pattern 的重复调用必须返回行为等价的 Codec。不支持或无效的 Pattern 会报错；Pattern 不是通用字符串转换。

## Raw 值与 Streaming {#raw-values-and-streaming}

### 支持的 Raw 类型 {#supported-raw-types}

| Raw 类 | JSON 形态 |
| --- | --- |
| `String` | String |
| `Boolean` | Boolean |
| `Number`、数字包装类型、`BigInteger`、`BigDecimal` | Number |
| `Map` | Object |
| `List` | Array |

使用固定 Raw 声明。`Object`、原生树类和任意 POJO 不是受支持的 Raw 类。Raw 容器声明为 `Map.class` 或 `List.class`，而不是具体集合实现。普通 Binding 应选择上表中的受支持数字类，而非自定义 Number 子类。

Codec 自身负责 Raw 表示；SJF4J 不会在 Codec 边界将其中的成员递归转换为强类型业务对象。内容应与 JSON 兼容（可包含 null），Map 使用字符串键。

### Object 与 Array 编码 {#object-and-array-encodings}

```java
@NodeValue
public final class Point {
    public final int x;
    public final int y;

    public Point(int x, int y) {
        this.x = x;
        this.y = y;
    }

    @ValueToRaw
    public Map<String, Object> toRaw() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("x", x);
        raw.put("y", y);
        return raw;
    }

    @RawToValue
    public static Point fromRaw(Map<String, Object> raw) {
        return new Point(Nodes.toInt(raw.get("x")), Nodes.toInt(raw.get("y")));
    }
}

Sjf4j sjf = new Sjf4j();
Point point = sjf.fromJson("{\"x\":1,\"y\":2}", Point.class);
String json = sjf.toJsonString(point); // {"x":1,"y":2}

NodeKind.of(point);     // VALUE_CODEC_MAP
JsonType.of(point);     // UNKNOWN
JsonType.rawOf(Point.class); // OBJECT
```

虽然 Point 编码为 Object，但 Point 实例在 OBNT 中仍是原子值，其 Raw Map 不是可导航的子树。List 编码遵循同样规则。如果模型成员需要独立遍历，应使用 Object Node 或 Array Node。Compiled 字段发现要求 Raw Map Codec 使用擦除后的 `Map` 类型声明，并显式处理其内容；注解方法可如上声明 `Map<String, Object>`。

### 直接 Streaming 回调 {#direct-streaming-callbacks}

对于专用 Binding，可使用 `ValueCodec.StreamingValueCodec` 为普通 Codec 增加可选的读写回调。例如，以下是 OrderId Codec 的另一种声明方式，而非同一格式的额外注册：

```java
ValueCodec<OrderId, String> ORDER_ID_STREAM =
        new ValueCodec.StreamingValueCodec<>(
                OrderId.class, String.class,
                id -> id.value, OrderId::new,
                parser -> new OrderId(parser.readString()),
                (generator, id) -> generator.writeStringValue(id.value));
```

回调恰好消费或写出一个非 null JSON 值，且必须保持 Codec 声明的 Wire 表示。某个可选回调传 null 时，该方向保留普通 Raw 转换。仍需提供 Encoder 与 Decoder，非 Streaming 操作依然使用它们。Streaming 是 Binding 优化，不是另一种值契约。只有专用读写能够明显减少开销时才使用；简单标量 Codec 通常不需要自定义 Streaming 路径。

## Null 与复制 {#null-and-copying}

### Null 契约 {#null-contract}

| 输入 | 行为 |
| --- | --- |
| 写入 Java null | 框架处理 null，不调用 Encoder 或 Streaming 回调 |
| 读取 JSON null | Java null，不调用 Decoder 或 Streaming 回调 |
| 非 null 值 / Raw 输入 | Codec 必须返回非 null 结果 |
| Raw Map/List 内部 null | 允许，由 Codec 负责内容 |

不要在 Codec 内实现 null 转非 null 默认值，或非 null 转 null 的转换。Binding 配置可以省略 null Object 成员，参阅 [Binding](/docs/binding)。`@NodeValue` 转换方法和复制回调遵循相同的非 null 契约。无效的非 null 输入应报错，而非返回 null。

### 可变值复制 {#copying-mutable-values}

Value Node 作为逻辑单元复制。默认 `valueCopy()` 返回原实例，不进行编码再解码。对于可变值，需要深复制时应提供返回独立值的复制 Hook：

```java
@NodeValue
public final class Counter {
    public int count;

    @RawToValue
    public Counter(Integer count) {
        this.count = count;
    }

    @ValueToRaw
    public Integer toRaw() {
        return count;
    }

    @ValueCopy
    public Counter copy() {
        return new Counter(count);
    }
}

Counter original = new Counter(1);
Counter copied = new Sjf4j().deepCopy(original);
original.count = 2;
// copied.count == 1
```

显式 Codec 可重写 `valueCopy(V)`，或为 SimpleValueCodec 提供第五个复制函数。不提供复制 Hook 时，深复制对象图可能保留可变 Codec 值的引用，包括采用 Identity Copy 的 `Date`、`Calendar` 等内置可变类型。不要根据 Codec 的 Raw 表示推断复制行为。

## 内置 Codec {#built-in-codecs}

以下值类型开箱即用，无须注册。

| Java 类型 | 默认格式 | 其他内置格式 / Pattern |
| --- | --- | --- |
| `UUID` | `standard`（UUID 字符串） | — |
| `URI`、`URL` | 未命名（URI/URL 字符串） | — |
| `Charset`、`Locale`、`Currency`、`ZoneId` | 未命名（名称、语言标签、代码或 ID） | — |
| `Path`、`File`、`Pattern`、`InetAddress` | 未命名（路径、正则或地址字符串） | — |
| `Duration`、`Period` | 未命名（ISO Duration 或 Period） | — |
| `Instant` | `iso` | `epochMillis`（Long） |
| `LocalDate`、`LocalTime`、`LocalDateTime` | `iso` | 日期时间 Pattern |
| `OffsetDateTime`、`OffsetTime`、`ZonedDateTime` | `iso` | 日期时间 Pattern |
| `java.util.Date`、`Calendar` | `iso` | — |
| `java.sql.Date`、`java.sql.Time` | `iso`（本地日期/时间） | — |
| `java.sql.Timestamp` | `iso`（本地日期时间） | `epochMillis`（Long） |

毫秒时间戳表示会丢失亚毫秒精度。SQL 日期与时间类型遵循本地日期时间语义，而非 `java.util.Date` 的 Instant 编码。Runtime 与 Compiled API 均可使用这些内置 Codec。

**API 参考（最新发布版本）：** [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html) · [ValueRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueRegistry.html) · [PatternedValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/PatternedValueCodec.html)
