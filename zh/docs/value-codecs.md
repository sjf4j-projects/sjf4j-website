---
title: "Value Codecs"
description: "为业务 Java 类型定义、注册和发现 SJF4J ValueCodec，支持命名格式和 Compiled Binding。"
translationSourceSha: "520fe921dee05df5fe782b2a47dedc1eb0c54b97"
---

# Value Codecs {#value-codecs}

**对于你能修改的类型，优先使用 `@NodeValue`**，配合 `@ValueToRaw` 和 `@RawToValue` 方法。对于第三方库的类型，或者不希望修改类型定义的场景，可以使用 `ValueCodec<V, R>`。基于注解的方式见 [Modeling (OBNT)](/docs/modeling#custom-value-types)。

Codec 负责在 Java 值 `V` 与兼容 JSON 的原始值 `R` 之间转换。在 OBNT 中，即使原始表示是 Map 或 List，业务类型仍属于**Value Node**。SJF4J 内置 `UUID`、`URI`、`Instant`、`LocalDate` 等常见类型的 Codec。

## ValueCodec 接口 {#valuecodec-interface}

`ValueCodec<V, R>` 定义业务值 `V` 与原始表示 `R` 的相互转换。核心契约如下：

```java
public interface ValueCodec<V, R> {
    Class<V> valueClazz();
    Class<R> rawClazz();

    R valueToRaw(V value);
    V rawToValue(R raw);

    default V valueCopy(V value) { return value; }
}
```

`valueClazz()` 指定业务类型；`rawClazz()` 指定与 JSON 兼容的原始类型（`String`、`Number`、`Boolean`、`Map` 或 `List`）。两个转换方向均只接受和返回**非 null 值**。SJF4J 自行处理 null，不调用 Codec。`valueCopy()` 和基于注解的值转换也遵循相同契约。违反契约的行为未规定。对于可变值，应重写 `valueCopy()`。简单的转换可以使用 `ValueCodec.SimpleValueCodec`，通过编码和解码函数实现。

## 声明 Codec {#declare-a-codec}

在普通接口中声明 `ValueCodec<V, R>` 字段。两个泛型参数都必须是具体类型。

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

## Runtime 注册 {#runtime-registration}

在应用启动时、SJF4J 分析相关类型之前逐个注册 Codec 实例：

```java
ValueRegistry.register(AppCodecs.ORDER_ID, "", false);

Sjf4j sjf4j = new Sjf4j();
OrderId id = sjf4j.fromJson("\"A-42\"", OrderId.class);
String json = sjf4j.toJsonString(id); // "A-42"
```

Runtime 注册全局生效。

## 命名格式 {#named-formats}

对于 Compiled API，使用 `@NodeValue` 在 Codec 字段上声明命名格式：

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

对于 Runtime API，使用前显式注册命名格式：

```java
ValueRegistry.register(AppCodecs.PREFIXED, "prefixed", false);
```

可以按属性指定格式，也可以为 Runtime 实例配置：

```java
class Purchase {
    @NodeProperty(valueFormat = "prefixed")
    public OrderId orderId;
}

Sjf4j sjf4j = Sjf4j.builder()
        .valueFormat(OrderId.class, "prefixed")
        .build();
```

Compiled API 中，未命名的 Codec 为默认实现，使用 `@NodeValue(format = "...", defaultCodec = true)` 可声明命名默认格式。单个接口内不允许重复格式或多个默认 Codec。Runtime API 中，第一个注册的 Codec 为默认实现，后续注册可通过 `forceDefault = true` 替换默认实现。

## Compiled 使用方式 {#compiled-usage}

在 Compiled 接口中声明 Codec 字段，或通过继承复用：

```java
@CompiledBinder
interface OrderBinder extends AppCodecs {
    @Read OrderId read(String json);
    @Write String write(OrderId value);
}
```

生成代码解析局部 Codec 无须全局注册。Runtime fallback 只使用 Runtime 注册的扩展。参阅 [Compiled APIs](/docs/compiled#extension-scope)。

## 原始值与流式处理 {#raw-values-and-streaming}

Codec 可以将 `String`、数字类型、`Boolean`、`Map` 或 `List` 声明为原始类型，**不能使用 `Object`**。Map/List 内部可以包含 null。Map 的值应使用 `Map<String, Object>`；SJF4J 不会在 Codec 边界递归绑定已带具体类型的 Map 内容。对于可变的逻辑值，应重写 `valueCopy()` 定义复制语义。

若希望在解析和写入时跳过中间原始值转换，可使用 `ValueCodec.StreamingValueCodec`。流式回调遵循相同的非 null 契约：每次读取或写入一个非 null JSON 值，JSON null 由框架处理。

**API 参考：** [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html) · [ValueRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueRegistry.html)
