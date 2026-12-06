---
title: "对象模型（OBNT）"
description: "了解 SJF4J 的 OBNT 对象模型、Java 类型表示、节点操作及扩展方式。"
translationSourceSha: "22f9af03f5458a97bdab11e23173aa9467edbc51"
---

# OBNT (Object-Based Node Tree)

SJF4J 将 **JSON 语义直接应用于普通 Java 对象**。OBNT (Object-Based Node Tree) 为 POJO、Map、List、JSON 容器及自定义类型提供统一的结构模型，**无需构建额外的 JSON 树**。

你可以继续使用符合业务需要的 Java 模型，同时调用相同的结构化 API。本页介绍 OBNT 模型；序列化、JSONPath、校验和对象映射分别在对应文档中说明。

## 理解 OBNT {#understanding-obnt}

```mermaid
graph BT
  node(("Object-Based <br/> Node Tree"))
  node --> object(("Object Node<br/> { }"))
    object ---> map("*Map")
    object --> jo("JsonObject")
    object ---> jojo(" &lt;JOJO&gt; <br/> (extends JsonObject)")
    object --> pojo(" &lt;POJO&gt; ")
  node --> array(("Array Node<br/> [ ]"))
    array ---> list("*List")
    array --> ja("JsonArray")
    array ---> jajo(" &lt;JAJO&gt; <br/> (extends JsonArray)")
    array --> arr("Array")
    array ---> set("Set")
  node --> value(("Value Node <br/> ..."))
    value --> string("*String")
    value ---> number("*Number")
    value --> boolean("*Boolean")
    value ---> nodeValue("&lt;Value&gt;")
```

*带星号（`*`）的类型，是在未指定目标 Java 类型时，JSON 值默认采用的原始表示。*

### 三种节点 {#three-kinds-of-nodes}

OBNT 将支持的 Java 值按结构分为三类：

| 节点 | 含义 | Java 表示 |
| --- | --- | --- |
| **Object Node** | 具有名称的成员 | `Map`、`JsonObject`、POJO、JOJO |
| **Array Node** | 有序的元素序列 | `List`、Java 数组、`JsonArray`、JAJO；`Set` 也支持，但有顺序限制 |
| **Value Node** | 标量、`null` 或自定义逻辑值 | `String`、数字、布尔值、枚举、`null`、`@NodeValue` 类型 |

关键在于：**Java 类不必继承 SJF4J 的基类**。普通 POJO 可以是 Object Node，`List` 可以是 Array Node，业务标识符也可以作为单一 Value Node。

第三方节点模型同样可以参与这三种类别，参阅 [ExternalNode 集成](#external-node-integration)。

### JSON 语义与 Java 表示 {#json-semantics-vs-java-representations}

OBNT 区分**值在 JSON 中表示什么**，以及**它在 Java 中如何存储**：

- `JsonType` 表示逻辑 JSON 类型：`OBJECT`、`ARRAY`、`STRING`、`NUMBER`、`BOOLEAN`、`NULL` 或 `UNKNOWN`；JSON Schema 语义中还使用 `INTEGER`。
- `NodeKind` 标识节点类别与 Java 表示，例如 `OBJECT_MAP`、`OBJECT_POJO` 和 `ARRAY_LIST`。
- `JsonType.rawOf(Class<?>)` 描述可从 Java 类确定的默认 Raw JSON 编码类型。

例如：

```java
Map<String, Object> user = new HashMap<>();

JsonType.of(user); // JsonType.OBJECT
NodeKind.of(user); // NodeKind.OBJECT_MAP
```

`Map`、POJO、JOJO 都可以是 `JsonType.OBJECT`，但各自具有不同的 `NodeKind`。对大多数业务代码而言，应关注 **JSON 结构**，而非内部表示类别。

对于自定义逻辑值，结构类型与 Raw 编码可能不同：

| 值的表示 | `NodeKind.of(value)` | `JsonType.of(value)` | `JsonType.rawOf(type)` |
| --- | --- | --- | --- |
| String 编码的 ValueCodec | `VALUE_CODEC_STRING` | `STRING` | `STRING` |
| Map 编码的 ValueCodec | `VALUE_CODEC_MAP` | `UNKNOWN` | `OBJECT` |
| List 编码的 ValueCodec | `VALUE_CODEC_LIST` | `UNKNOWN` | `ARRAY` |

使用 Map 或 List 编码的逻辑值仍然是 Value Node：`NodeKind.of(value).isValue()` 为 true。其 Raw 编码并不是原始 Java 对象中可遍历的子树。`JsonType.of()` 描述逻辑形态，不调用 Codec；`rawOf()` 使用默认编码，而非某个属性单独指定的格式。

### 无需中间树 {#no-intermediate-tree-required}

典型的动态对象图使用 `Map<String, Object>` 表示对象，`List<Object>` 表示数组，普通 Java 标量表示叶子节点。强类型模型则可以使用 POJO 等其他受支持的表示。

SJF4J 直接操作这些 Java 对象。导航、补丁或校验之前，不需要把每个节点包装成新的 AST。底层对象仍可被应用程序原样使用。

## 数据表示方式 {#representing-data}

### Object Node {#object-nodes}

JSON 对象通常有四种表示：

| 表示 | 适用场景 |
| --- | --- |
| `Map<String, Object>` | 键和值动态变化，使用标准 Java 集合即可 |
| `JsonObject` | 需要带有便捷 JSON 风格访问方法的动态对象 |
| **POJO** | 需要稳定、强类型的 Java 数据契约 |
| **JOJO** | 既需要强类型 Java 属性，又需要保留未声明的 JSON 成员 |

**JOJO (JSON Object Java Object)** 继承 `JsonObject`。声明过的成员仍是普通 Java 属性，未声明的成员则可以作为动态成员保留下来。

```java
public class User extends JsonObject {
    public String name;
    public List<User> friends;
}

String json = """
        {
          "name": "Alice",
          "friends": [{"name": "Bill", "active": true}, {"name": "Cindy"}],
          "age": 18
        }
        """;
User user = new Sjf4j().fromJson(json, User.class);

String name = user.name;                // Declared property
Integer age = user.getInt("age");       // Dynamic member
```

`Nodes.inspect(...)` 可查看两类属性的区别，包括嵌套 JOJO（以下输出已简化）：

```java
System.out.println(Nodes.inspect(user));
// @User{*name=Alice, *friends=[@User{*name=Bill, *friends=null, active=true}, ...], age=18}
//        └─────────────┴─────┬─────────┴────────────┘             └───────────┬──────┘
//                            ↓                                                ↓
//              Declared properties in POJO/JOJO                    Dynamic members in JOJO
```

输出中的 `*` 标记已声明的 Java 属性；`age`、`active` 等不带星号的成员是从 JSON 保留下来的动态属性。你还可以通过 `user.put("verified", true)` 在运行时添加成员。

这是一种**开放对象模型**：稳定字段保留 Java 类型，扩展字段不必修改类定义就能访问。如果领域模型不需要动态字段，POJO 仍是更简单的默认选择。

| 操作 | POJO | JOJO |
| --- | --- | --- |
| 读取已声明属性 | 属性可读时 | 属性可读时 |
| 写入已声明属性 | 属性可写时 | 属性可写时 |
| 添加未声明成员 | 不支持 | 支持 |
| 删除已声明属性 | 不支持 | 不支持 |
| 删除动态成员 | 不适用 | 支持 |

两种模型的已声明属性均属于固定结构：为可写且允许 null 的属性赋 Java null，只会改变属性值，不会删除属性。JOJO 的 `clear()` 仅清除动态成员。

### Array Node {#array-nodes}

Array Node 也有多种表示：

| 表示 | 适用场景 |
| --- | --- |
| `List` | 标准、可扩容的 Java 元素序列 |
| Java 数组 | 元素类型和长度固定 |
| `Set` | 需要唯一性，但不能依赖 JSON 数组顺序 |
| `JsonArray` | 需要按下标访问和修改的 JSON 风格 API |
| **JAJO** | 需要扩展 `JsonArray` 的专用子类 |

**JAJO (JSON Array Java Object)** 继承 `JsonArray`。与 JOJO 不同，它表示的是数组，不添加按名称访问的动态对象成员。子类可以重写 `elementClass()` 来约束非 null 元素类型：

```java
public class Labels extends JsonArray {
    @Override
    public Class<?> elementClass() {
        return String.class;
    }
}

Labels labels = new Labels();
labels.add("java");
labels.add("json");
String last = labels.getString(-1); // "json"
```

按索引访问时，负索引按 size + index 归一化，`-1` 代表最后一个元素。对于可变、可扩容的 List 或 JsonArray，应区分替换、插入和追加：

```java
List<String> roles = new ArrayList<>(Arrays.asList("reader", "writer"));

Nodes.setInArray(roles, 0, "viewer"); // ["viewer", "writer"]
Nodes.addInArray(roles, 1, "editor"); // ["viewer", "editor", "writer"]
Nodes.putInArray(roles, 3, "admin");  // append at size
Nodes.removeInArray(roles, -1);      // remove "admin"
```

`setInArray` 要求索引已存在；`putInArray` 替换已有元素或在索引等于 size 时追加。带索引的 `addInArray` 插入并移动后续元素，不带索引的重载则追加。这些操作不会创建稀疏数组。Java 数组仅支持范围内的替换；Set 支持按迭代顺序访问与添加值，不支持按位置替换、插入或删除。OBNT 不会改变 Java 集合的约束。

### Value Node {#value-nodes}

普通字符串、数字、布尔值及 null 都是 OBNT 的叶子节点。枚举及受支持的业务标量类型也可以作为值。

当 Java 类型应当被视为**一个逻辑值**，而不是可遍历的属性对象时，可以使用 `@NodeValue`。例如，`UserId` 可表示为单个 JSON 字符串。ValueCodec 也可能用 Map/List 作为原始编码，但这种编码**不会让逻辑值变成可遍历的 OBNT 对象或数组**。

自定义值的转换契约参阅[自定义值类型](#custom-value-types)。

### Optional {#optional}

SJF4J 将 JDK 的 `Optional<T>`、`OptionalInt`、`OptionalLong` 和 `OptionalDouble` 视为 OBNT 的**透明包装类型（Transparent Wrappers）**。它们不是第四种 Node：内部值决定 JSON 结构，Java 表示仍保留包装类型。Runtime API 原生支持这些类型，无须额外的 Optional 模块或 ValueCodec。

| Java 值 | `NodeKind.of(value)` | `JsonType.of(value)` | 默认 JSON 表示 |
| --- | --- | --- | --- |
| `null` | `VALUE_NULL` | `NULL` | `null` |
| `Optional.of("Alice")` | `OPTIONAL` | `STRING` | `"Alice"` |
| `Optional.of(true)` | `OPTIONAL` | `BOOLEAN` | `true` |
| `Optional.of(Map.of("x", 1))` | `OPTIONAL` | `OBJECT` | `{"x":1}` |
| `Optional.of(List.of(1, 2))` | `OPTIONAL` | `ARRAY` | `[1,2]` |
| `OptionalInt.of(18)` | `OPTIONAL_INT` | `NUMBER` | `18` |
| `OptionalLong.of(18L)` | `OPTIONAL_LONG` | `NUMBER` | `18` |
| `OptionalDouble.of(1.5)` | `OPTIONAL_DOUBLE` | `NUMBER` | `1.5` |
| `Optional.empty()` | `OPTIONAL` | `NULL` | `null` |
| `OptionalInt.empty()` | `OPTIONAL_INT` | `NULL` | `null` |
| `OptionalLong.empty()` | `OPTIONAL_LONG` | `NULL` | `null` |
| `OptionalDouble.empty()` | `OPTIONAL_DOUBLE` | `NULL` | `null` |
| `Optional.of(Optional.of(1))` | `OPTIONAL` | `NUMBER` | `1` |
| `Optional.of(Optional.empty())` | `OPTIONAL` | `NULL` | `null` |

Optional 可以出现在根值、属性、Map 条目、集合元素或嵌套泛型中。嵌套 Optional 不增加 JSON 结构或路径层级；任意一层为空，整体 JSON 语义即为 null。`JsonType.rawOf(Optional.class)` 返回 `UNKNOWN`，因为仅凭类无法确定内部值的形态。与原子的 ValueCodec 值不同，Optional 包裹的 Object 和 Array 可以直接遍历，并在 Java 表示允许时修改。

参阅 [Binding](/docs/binding#optional-types)、[Mapping](/docs/mapping#optional-types) 和 [Navigating](/docs/navigating#creating-missing-containers)。当前说明适用于 Runtime API；完整的 Compiled Optional 支持尚未提供。

### 如何选择表示方式 {#choosing-a-representation}

优先使用能表达业务契约的最简单模型：

- **领域实体和 DTO：** 首选 POJO。
- **带可扩展字段的强类型数据：** 使用 JOJO。
- **大部分字段都是动态的：** 使用 `Map` 或 `JsonObject`。
- **元素序列：** 使用 `List` 或 Java 数组；需要实例级 JSON API 时使用 `JsonArray`，专用数组类型可选择 JAJO。
- **业务标量包装类型：** 如果语义上是单个值，使用 `@NodeValue`。

选择依据是**你的 Java 模型**，而不是具体解析器。即使数据来自不同 JSON 或 YAML 后端，仍然可以使用 POJO。

## 使用 Nodes API {#working-with-nodes}

### 统一的结构化 API {#one-structural-api-for-java-values}

`Nodes` 是 OBNT 的静态工具 API，无须先实例化 `JsonObject` 或 `JsonArray`，就能对不同 Java 表示执行一致的结构化操作：

```java
Map<String, Object> user = new HashMap<>();
Nodes.putInObject(user, "name", "Alice");

String name = Nodes.toString(Nodes.getInObject(user, "name"));

List<Object> roles = new ArrayList<>();
Nodes.addInArray(roles, "reader");
Object first = Nodes.getInArray(roles, 0);
```

同样的对象操作可以应用于受支持的 POJO 等 Object Node。修改是否成功仍取决于底层 Java 表示是否允许；只读或固定大小的结构不会因为 OBNT 而变成可修改。

### 便捷的实例方法 {#convenient-instance-apis}

`JsonObject` 和 `JsonArray` 也提供对应的实例方法，适合直接操作：

```java
JsonObject user = JsonObject.of("name", "Alice", "active", true);

String name = user.getString("name");
user.put("city", "Berlin");

JsonArray roles = JsonArray.of("reader", "writer");
roles.add("admin");
String last = roles.getString(-1); // "admin"
```

编写与对象表示无关的代码时使用 `Nodes`；明确采用这些容器时，可以使用它们的实例 API。

### Null 与存在性 {#null-and-presence}

缺失成员与值为 JSON null 的成员不同。仅凭结构 Getter 的返回值不一定能区分两者，应使用存在性检查。

```java
JsonObject obj = JsonObject.of("name", null);

obj.getNode("name");        // null
obj.getNode("missing");     // null
obj.containsKey("name");    // true
obj.containsKey("missing"); // false

JsonArray items = JsonArray.of("reader", null);
items.containsIndex(1);     // true
items.containsIndex(2);     // false
```

对于任意 OBNT 表示，使用 `Nodes.containsInObject(node, key)` 和 `Nodes.containsInArray(node, index)`。POJO/JOJO 可读的已声明属性即使值为 null 也存在；仅可写属性不属于读取视图。

将允许 null 的成员或元素设置为 Java null 会存储 JSON null；删除则在受支持时改变成员集合或数组长度。导航、补丁和校验均依赖这一区别。Binding 可以根据配置在序列化时省略 null 成员，但不会将它们从原始模型中删除。

Optional 不改变成员存在性。以下以 `JsonObject` 的同一个成员为例（missing 表示该 key 不存在）：

| 成员状态 / 存储值 | `getNode(key)` | `containsKey(key)` | `hasNonNull(key)` | `getNode(key, "NA")` |
| --- | --- | --- | --- | --- |
| `missing` | `null` | `false` | `false` | `"NA"` |
| `null` | `null` | `true` | `false` | `"NA"` |
| `Optional.empty()` | `Optional.empty()` | `true` | `false` | `"NA"` |
| `Optional.of(Optional.empty())` | `Optional.of(Optional.empty())` | `true` | `false` | `"NA"` |
| `Optional.of("Alice")` | `Optional.of("Alice")` | `true` | `true` | `Optional.of("Alice")` |

Array 的索引存在性同理。无默认值的结构读取保留原始 Java 表示；带默认值的读取、类型化读取及 JSON 语义判空理解包装内容。Java 存储操作（如 `computeIfAbsent()` 和 `setIfAbsent()`）仍以实际存储的引用为准。

### 严格访问与类型转换 {#strict-access-vs-conversion}

标量读取有两种刻意区分的行为：

- `toXxx()` 要求兼容的标量类型，仅在同类标量内部做严格转换。
- `asXxx()` 允许受支持的跨类型强制转换，例如将数字字符串转为整数。

```java
Object value = "123";

String text = Nodes.toString(value); // "123"
Integer number = Nodes.asInt(value); // 123
Nodes.toInt(value);                   // Error: not a numeric node
```

对于 Java `null` 输入，两者都返回 `null`。对不兼容的非 null 值，即使是宽松转换也可能报错；它不意味着忽略异常。`JsonObject` 和 `JsonArray` 的 getter 也遵循同样的区别，例如 `getInt` 与 `getAsInt`。

### 遍历、相等性和复制 {#traversal-equality-and-copying}

当结果应由 JSON 结构而不是 Java 表示细节决定时，可使用结构化操作：

```java
Nodes.forEachObject(user, (key, value) ->
        System.out.println(key + ": " + value));

boolean same = Nodes.equals(
        JsonObject.of("count", 1),
        Collections.singletonMap("count", 1L)); // true

JsonObject copy = user.copy();     // Shallow: nested values are shared
JsonObject deep = user.deepCopy(); // Recursively copies supported nodes
JsonObject another = Sjf4j.global().deepCopy(user);
```

`Nodes.equals(...)` 按 JSON 结构和值比较，不要求 Java 容器类型相同；数字按数值比较。`Nodes.hash(...)` 遵循相同的结构化语义。

`Nodes.copy(...)` 和容器的 `copy()` 方法是**浅复制**：只复制最外层结构，嵌套引用仍被共享。深复制递归复制受支持的可变节点。对于任意受支持的 OBNT 模型可使用 `Sjf4j.deepCopy()`，也可使用 `JsonObject` / `JsonArray` 的实例方法。不可变值可以直接复用。使用 ValueCodec 的值遵循相应 Codec 的复制契约；没有复制钩子时，可变值也可能保留原引用。参阅 [Value Codecs](/docs/value-codecs#copying-mutable-values)。

对于 Optional，`Nodes.equals(OptionalInt.of(1), 1L)` 与 `Nodes.equals(Optional.empty(), null)` 都为 true，Hash 遵循同样的 JSON 语义。浅复制 Optional 时，对内部值应用浅复制并保留包装层；深复制则递归复制内部值。不可变包装及内容可直接复用。

高级操作可参考：[`NodeWalker`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-core/src/main/java/org/sjf4j/node/NodeWalker.java)（结构访问与递归遍历）、[`NodeMapper`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-core/src/main/java/org/sjf4j/node/NodeMapper.java)（Java 节点表示之间的运行时转换），以及 [`NodeStream`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-core/src/main/java/org/sjf4j/node/NodeStream.java)（结合 JSONPath 的流式处理）。

完整方法签名参阅 [Javadocs](https://javadoc.io/doc/org.sjf4j/sjf4j-core)。

## 扩展对象模型 {#customizing-the-model}

默认模型可直接用于普通 Java 对象。以下扩展机制允许你控制 Java 类型如何参与 OBNT，但不改变底层 JSON 语义。

### 属性建模 {#property-modeling}

使用 `@NodeObject` 配置类级别的属性发现和命名规则；使用 `@NodeProperty` 指定单个属性的名称、别名或值格式。

```java
@NodeObject(naming = NamingStrategy.SNAKE_CASE)
public class Account {
    @NodeProperty("id")
    public String accountId;

    public String displayName;
}
```

这里 `accountId` 映射到 `id`，`displayName` 根据 snake_case 规则映射为 `display_name`。类级 `propertyStrategy` 可以选择字段或 JavaBean 属性发现策略。JOJO 还可通过 `readDynamic` 和 `writeDynamic` 控制读取时是否保留未知字段，以及写出时是否包含动态成员；两者默认为 true。Binding 读取时接受别名，结构操作则使用 JSON 主属性名。完整属性及构造规则参阅 [Binding](/docs/binding)。

这些注解用于配置对象模型，并不要求所有 Java 类都添加注解。

### 多态类型 {#polymorphic-types}

`@OneOf` 用于声明：当字段类型有多种实现时，应如何选择具体子类型。

```java
interface Animal {}

class Dog implements Animal {
    public String name;
}

class Cat implements Animal {
    public String name;
}

class Zoo {
    @OneOf(discriminatorKey = "kind", cases = {
        @OneOfCase(type = Dog.class, when = "dog"),
        @OneOfCase(type = Cat.class, when = "cat")
    })
    public Animal pet;
}
```

对于包含 `"kind": "dog"` 的 `pet` 对象，绑定可以选择 `Dog`。SJF4J 也支持按形态和 Discriminator 选择具体类型。支持的模式与示例参阅 [Binding](/docs/binding) 和 [Object Mapping](/docs/mapping)。

### 自定义值类型 {#custom-value-types}

值类型可以自行声明它的原始表示：

```java
@NodeValue
public final class UserId {
    private final String value;

    public UserId(String value) {
        this.value = value;
    }

    @ValueToRaw
    public String toRaw() {
        return value;
    }

    @RawToValue
    public static UserId fromRaw(String raw) {
        return new UserId(raw);
    }
}
```

这样 `UserId` 就成为 Value Node，序列化为 JSON 字符串，而不是带 `value` 属性的对象。两个转换方向均只接受和返回非 null 值，null 由 SJF4J 处理，不调用转换方法。

对于可复用或跨格式的转换，SJF4J 也支持注册 `ValueCodec`。编解码器返回的 Map/List 只是**编码表示**，不会改变逻辑节点类别。注册方式、命名格式和扩展示例详见 [Value Codecs](/docs/value-codecs)。

### ExternalNode 集成 {#external-node-integration}

`ExternalNode` 将第三方节点模型接入 OBNT。一个 Adapter 可以表示 Object、Array 或 Value Node，也可以支持同一原生树中的多种形态。已有树保留原始表示与修改约束。SJF4J 为受支持的原生 JSON 模型提供 Adapter；内置模型、自定义 Adapter 及注册方式参阅 [External Nodes](/docs/external-nodes)。

## 与其他功能的关系 {#beyond-modeling}

OBNT 提供共用的**结构**，其他 SJF4J 能力则提供不同的**操作**：

| 功能 | 提供的能力 |
| --- | --- |
| [Binding](/docs/binding) | 在不同格式和后端之间读写受支持的 Java 模型 |
| [Navigating](/docs/navigating) | 使用 JSONPath 与 JSON Pointer 查询和更新对象图 |
| [Patching](/docs/patching) | 将 JSON Patch 和 Merge Patch 应用于受支持的对象 |
| [Validating](/docs/validating) | 直接使用 JSON Schema 校验 Java 值 |
| [Object Mapping](/docs/mapping) | 在对象模型之间转换，并生成专用映射器 |

Compiled API 可以优化受支持的绑定、导航、校验和映射操作，但 **OBNT 本身不要求注解处理**。你可以从普通 Java 对象和 Runtime API 开始，再按需采用Compiled 实现。

了解更多：[Compiled APIs](/docs/compiled)

**API 参考（最新发布版本）：** [Nodes](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/Nodes.html) · [JsonObject](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/JsonObject.html) · [JsonArray](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/JsonArray.html) · [@OneOf](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/node/OneOf.html)
