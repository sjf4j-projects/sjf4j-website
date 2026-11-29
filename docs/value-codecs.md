---
title: "Value Codecs"
description: "Define, register, and discover SJF4J value codecs for domain-specific Java types, named formats, and compiled binding."
---

# Value Codecs

**For a type you own, prefer `@NodeValue`** with `@ValueToRaw` and `@RawToValue` methods. Use a `ValueCodec<V, R>` when the type comes from an external library or you want to keep its definition unchanged. See [Modeling (OBNT)](/docs/modeling#custom-value-types) for the annotation-based approach.

A codec converts a Java value `V` to and from a JSON-compatible raw value `R`. In OBNT, it remains a **logical value node**, even when its raw representation is a Map or List. SJF4J includes codecs for common types such as `UUID`, `URI`, `Instant`, and `LocalDate`.

## ValueCodec Interface

`ValueCodec<V, R>` defines how a Java value `V` maps to a raw representation `R`. Its core contract is:

```java
public interface ValueCodec<V, R> {
    Class<V> valueClazz();
    Class<R> rawClazz();

    R valueToRaw(V value);
    V rawToValue(R raw);

    default V valueCopy(V value) { return value; }
}
```

`valueClazz()` identifies the domain type; `rawClazz()` identifies its JSON-compatible shape (`String`, `Number`, `Boolean`, `Map`, or `List`). The two conversion methods handle writing and reading; `null` represents JSON null. Override `valueCopy()` for mutable values. For simple conversions, `ValueCodec.SimpleValueCodec` accepts encoder and decoder functions, as shown below.

## Declare a Codec

Declare `ValueCodec<V, R>` fields on an ordinary interface. Both generic arguments must be concrete classes.

```java
final class OrderId {
    public final String value;

    public OrderId(String value) {
        this.value = value;
    }
}

interface AppCodecs {
    ValueCodec<OrderId, String> ORDER_ID =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> id.value, OrderId::new);
}
```

## Runtime Registration

Register the codec interface during application startup, before SJF4J analyzes the affected types:

```java
ValueRegistry.register(AppCodecs.class);

Sjf4j sjf4j = new Sjf4j();
OrderId id = sjf4j.fromJson("\\\"A-42\\\"", OrderId.class);
String json = sjf4j.toJsonString(id); // "A-42"
```

Runtime registration is global.

## Named Formats

Use `@NodeValue` on a codec field to declare a named representation:

```java
interface AppCodecs {
    ValueCodec<OrderId, String> ORDER_ID =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> id.value, OrderId::new);

    @NodeValue(format = "prefixed")
    ValueCodec<OrderId, String> PREFIXED =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> "ord:" + id.value,
                    raw -> new OrderId(raw.substring(4)));
}
```

Select a format on a property or configure a Runtime instance:

```java
class Purchase {
    @NodeProperty(valueFormat = "prefixed")
    public OrderId orderId;
}

Sjf4j sjf4j = Sjf4j.builder()
        .valueFormat(OrderId.class, "prefixed")
        .build();
```

An unnamed codec is the default. Use `@NodeValue(format = "...", defaultCodec = true)` to declare a named default. Duplicate formats and multiple defaults in one interface are rejected.

## Compiled Usage

Declare codec fields on a compiled interface or inherit them:

```java
@CompiledBinder
interface OrderBinder extends AppCodecs {
    @Read OrderId read(String json);
    @Write String write(OrderId value);
}
```

Generated code resolves local codecs without global registration. Runtime fallback uses only Runtime registrations. See [Compiled APIs](/docs/compiled#extension-scope).

## Raw Values and Streaming

A codec may declare a raw `String`, numeric type, `Boolean`, `Map`, or `List`—not `Object`. Map values should use `Map<String, Object>`; SJF4J does not recursively bind typed Map contents at the codec boundary. For mutable logical values, override `valueCopy()` to define copy semantics.

For specialized parsing and writing without intermediate raw conversion, use `ValueCodec.StreamingValueCodec`. The ordinary `valueToRaw()` and `rawToValue()` contract remains available.

**API Reference:** [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html) · [ValueRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueRegistry.html)
