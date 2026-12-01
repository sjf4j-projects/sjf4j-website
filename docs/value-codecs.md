---
title: "Value Codecs"
description: "Model domain values, use built-in codecs, select formats, and define custom value conversions in SJF4J."
---

# Value Codecs {#value-codecs}

A ValueCodec converts a domain value into a JSON-compatible raw representation and back. In [OBNT](/docs/modeling), that domain value is one logical Value Node, not a POJO whose properties are independently traversable. Codecs are shared by supported binding, mapping, navigation and validation operations.

Common Java types work without custom declarations or registration. The default encoding is a JSON string for the built-in types below; selected timestamp types also support a numeric representation.

```java
Sjf4j sjf = new Sjf4j();

Instant instant = Instant.parse("2026-01-02T03:04:05Z");
String json = sjf.toJsonString(instant);
// "2026-01-02T03:04:05Z"

Instant restored = sjf.fromJson(json, Instant.class);
UUID id = sjf.fromJson("\"123e4567-e89b-12d3-a456-426614174000\"", UUID.class);
```

See the [complete built-in codec list](#built-in-codecs) below.

## Annotation-based Value Types {#annotation-based-value-types}

For a type you own, prefer `@NodeValue` with conversion methods. No registration is required. Use a codec field when the type cannot be modified, when several named encodings are needed, or when conversion logic should be separate from the type.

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

| Annotation | Declaration |
| --- | --- |
| `@NodeValue` | On the value class |
| `@ValueToRaw` | Non-static, no-argument encoder returning the supported raw type |
| `@RawToValue` | One-argument constructor or static factory returning the value type |
| `@ValueCopy` | Optional non-static, no-argument method returning the value type |

The decoder parameter must match the encoder return type after primitive boxing. The encoder and decoder each have one declaration. Both conversion directions accept and return non-null values only. For copy behavior, see [Copying mutable values](#copying-mutable-values).

## Custom ValueCodec {#custom-valuecodec}

### ValueCodec interface {#valuecodec-interface}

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

`V` is the domain type; `R` is its fixed raw representation. Implement these methods directly for custom behavior, or use `ValueCodec.SimpleValueCodec` for function-based conversions. Do not redefine native OBNT types such as String, Number, Map or List as codec-backed domain types.

### Declare a codec {#declare-a-codec}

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

The four constructor arguments are the value class, raw class, encoder and decoder. A fifth optional function supplies a copier. Use a shared interface to reuse declarations across multiple Compiled APIs and Runtime registration. For Compiled discovery, the field must declare concrete, non-parameterized value and raw class arguments; do not use wildcards or a raw ValueCodec field.

### Runtime registration {#runtime-registration}

```java
ValueRegistry.register(AppCodecs.ORDER_ID, "", false);

Sjf4j sjf = new Sjf4j();
OrderId id = sjf.fromJson("\"A-42\"", OrderId.class);
String json = sjf.toJsonString(id); // "A-42"
```

Register custom codecs once during application initialization, before SJF4J analyzes the value type or models containing it. The Runtime registry is global and shared by all Sjf4j instances; registering a new codec does not refresh metadata already cached for a type. An empty format (or null) represents the unnamed format. The third argument, `forceDefault`, selects whether a newly registered format replaces the existing default. Register each format explicitly; annotating an interface field does not register it at runtime.

A registered codec also controls how the value participates in other Runtime operations:

```java
String raw = Nodes.toString(id); // "A-42"
OrderId restored = sjf.convert("A-42", OrderId.class);
```

Codec lookup prefers an exact type registration, then an annotated value binding, then the nearest registered superclass or interface. Equally near matching registrations are ambiguous. A codec inherited from a supertype can encode a compatible subtype; decoding into that subtype requires its own compatible value binding.

### Compiled usage {#compiled-usage}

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

Declare a codec directly on a compiled interface, or inherit a shared interface as above. The same declaration can be used for supported Compiled Mapping, JDBC Mapping, Navigation and Validation operations. Local declarations are not global registrations. Runtime type resolution uses the Runtime registry; see [Compiled APIs](/docs/compiled#extension-scope) for extension scope and [Installation](/docs/installation) for annotation processing.

## Named Formats {#named-formats}

### Multiple representations for one value type {#multiple-representations-for-one-value-type}

A named format is a separate codec for the same Java value type. Formats may use the same raw type or different JSON shapes. For example, extend the existing OrderId codecs with a prefixed string representation:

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

The field annotation names the format for Compiled discovery; the Runtime registration supplies the name explicitly. A format name is unique within a value type and scope. Do not reuse the same codec instance under several Runtime format names.

### Selecting a default format {#selecting-a-default-format}

| Scope | Default selection |
| --- | --- |
| Runtime | First registered codec; a later registration can set `forceDefault = true` |
| Compiled | Unnamed codec, or a named codec with `@NodeValue(defaultCodec = true)`; otherwise a discovered named format |

In one Compiled extension scope, do not declare duplicate formats or multiple explicit defaults for the same value type. A named default should be the only default declaration for that type. Prefer an explicit default when several named formats exist rather than relying on discovery order.

### Selecting a property or Runtime format {#selecting-a-property-or-runtime-format}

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

A property-level format overrides the Runtime instance's type-level format. Without either, writes use the selected default codec. An explicit property format selects that codec for both reading and writing. Compiled interfaces use the declared extensions and property rules rather than inheriting a Runtime instance's format configuration. A compiled binder for Purchase should inherit `PurchaseCodecs` to make both declarations available.

### Reading different JSON shapes {#reading-different-json-shapes}

A type can accept more than one raw JSON shape. Instant already supports both an ISO string and a numeric epoch-millisecond input:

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

For reads without an explicit property format or pattern, codec selection considers the input JSON shape. Within that shape, the matching configured Runtime preference is chosen first, then the default if compatible, then the first available codec of that shape. An unmatched input shape fails. A Runtime instance format is therefore a read preference, not a restriction to a single input shape. Writes select a specific format. Codecs sharing a raw shape are not tried one after another on decode failure; select the intended format explicitly when needed.

## Date and Time Patterns {#date-and-time-patterns}

Use `@NodeProperty(valuePattern = "...")` to customize the textual representation for a pattern-capable codec. Patterns follow Java DateTimeFormatter conventions.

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

A pattern takes precedence over `valueFormat` and parameterizes the default codec. It applies to both reading and writing. Built-in pattern support is listed in [Built-in Codecs](#built-in-codecs); do not assume every temporal type supports it. For custom codecs implement `PatternedValueCodec<V, R>` and its `withPattern(String)` method, returning an equivalently configured codec for repeated calls with the same pattern. An unsupported or invalid pattern fails; a pattern is not a general-purpose string transformation.

## Raw Values and Streaming {#raw-values-and-streaming}

### Supported raw types {#supported-raw-types}

| Raw class | JSON shape |
| --- | --- |
| `String` | String |
| `Boolean` | Boolean |
| `Number`, boxed numeric types, `BigInteger`, `BigDecimal` | Number |
| `Map` | Object |
| `List` | Array |

Use fixed raw declarations. `Object`, native tree classes and arbitrary POJOs are not supported raw classes. For raw containers declare `Map.class` or `List.class`, not a concrete collection implementation. In ordinary binding, choose one of the supported numeric classes in the table rather than a custom Number subtype.

The codec owns the raw representation; SJF4J does not recursively convert its members to typed domain objects at the codec boundary. Use JSON-compatible contents (including null), with string keys for Maps.

### Object and array encodings {#object-and-array-encodings}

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

Although Point is encoded as an object, the Point instance is still atomic in OBNT. Its raw Map is not a navigable subtree. List encodings follow the same rule. For a model whose members should be traversed independently, use an Object Node or Array Node instead. In a raw Map codec declaration, use the erased `Map` type for Compiled field discovery and handle its contents explicitly; annotated methods can express `Map<String, Object>` as above.

### Direct streaming callbacks {#direct-streaming-callbacks}

For specialized binding, `ValueCodec.StreamingValueCodec` adds optional read/write callbacks to an ordinary codec. For example, the following is an alternative declaration of the OrderId codec, not another registration of the same format:

```java
ValueCodec<OrderId, String> ORDER_ID_STREAM =
        new ValueCodec.StreamingValueCodec<>(
                OrderId.class, String.class,
                id -> id.value, OrderId::new,
                parser -> new OrderId(parser.readString()),
                (generator, id) -> generator.writeStringValue(id.value));
```

A callback consumes or writes exactly one non-null JSON value and must preserve the codec's declared wire representation. Pass null for an optional callback to retain the ordinary raw conversion for that direction. Keep the encoder and decoder: non-streaming operations still use them. Streaming is an optimization for binding, not a different value contract. Use it when specialized reading/writing avoids meaningful overhead; simple scalar codecs usually need no custom streaming path.

## Null and Copying {#null-and-copying}

### Null contract {#null-contract}

| Input | Behavior |
| --- | --- |
| Java null on write | Framework handles null; no encoder or streaming callback |
| JSON null on read | Java null; no decoder or streaming callback |
| Non-null value / raw input | Codec must return a non-null result |
| Null inside raw Map/List | Allowed; contents are owned by the codec |

Do not implement null-to-non-null defaults or non-null-to-null conversions inside codecs. A null object member may be omitted by binding configuration; see [Binding](/docs/binding). The same non-null contract applies to `@NodeValue` conversion methods and copy callbacks. Invalid non-null inputs should fail rather than return null.

### Copying mutable values {#copying-mutable-values}

Value Nodes are copied as logical units. By default, `valueCopy()` returns the original instance; it does not perform an encode/decode round trip. For mutable values, supply a copy hook that returns an independent value when deep copying is required:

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

For an explicit codec, override `valueCopy(V)`, or pass a copier as the fifth argument to SimpleValueCodec. Without a copy hook, deep copying a graph may retain references to mutable codec-backed values, including built-in mutable types such as `Date` and `Calendar` whose codecs use identity copying. Do not rely on a codec's raw representation to infer its copying behavior.

## Built-in Codecs {#built-in-codecs}

The following value types are supported out of the box. No registration is required.

| Java type | Default format | Other built-in formats / patterns |
| --- | --- | --- |
| `UUID` | `standard` (UUID string) | — |
| `URI`, `URL` | Unnamed (URI/URL string) | — |
| `Charset`, `Locale`, `Currency`, `ZoneId` | Unnamed (name, language tag, code or ID) | — |
| `Path`, `File`, `Pattern`, `InetAddress` | Unnamed (path, regex or address string) | — |
| `Duration`, `Period` | Unnamed (ISO duration or period) | — |
| `Instant` | `iso` | `epochMillis` (Long) |
| `LocalDate`, `LocalTime`, `LocalDateTime` | `iso` | Date/time pattern |
| `OffsetDateTime`, `OffsetTime`, `ZonedDateTime` | `iso` | Date/time pattern |
| `java.util.Date`, `Calendar` | `iso` | — |
| `java.sql.Date`, `java.sql.Time` | `iso` (local date/time) | — |
| `java.sql.Timestamp` | `iso` (local date-time) | `epochMillis` (Long) |

The epoch-millisecond representation loses sub-millisecond precision. SQL date and time types use their local date/time semantics, not the instant-based encoding of `java.util.Date`. These built-ins are available to both Runtime and Compiled APIs.

**API Reference (latest release):** [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html) · [ValueRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueRegistry.html) · [PatternedValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/PatternedValueCodec.html)
