---
title: "对象导航"
description: "使用 JSONPath、JSON Pointer、Compiled Navigation 和 Streaming Navigation 导航 Java 对象及序列化 JSON、YAML。"
translationSourceSha: "55ff81a714e2b9de9c9984114d3dcbaccab3d518"
---

# 对象导航 {#navigating}

SJF4J 将 **JSONPath (RFC 9535)** 和 **JSON Pointer (RFC 6901)** 应用于 Java 对象及序列化输入。Runtime Navigation 和 Compiled Navigation 操作受支持的 OBNT 模型；Streaming Navigation 则直接对序列化 JSON 或 YAML 执行路径查询，无须先构建完整文档树。

动态表达式使用 Runtime Navigation；针对 Java 对象和 OBNT Node 的构建期固定路径使用 Compiled Navigation；直接导航序列化输入则使用 Streaming Navigation。Compiled Navigation 与 Streaming Navigation 共用 `@CompiledNavigator` 声明入口，但采用不同的执行模型。

## Runtime Navigation {#runtime-navigation}

解析一次路径，即可在不同对象表示之间复用：

```java
JsonPath path = JsonPath.parse("$.address.city");

String city1 = path.get(user, String.class);
String city2 = path.get(map, String.class);
String city3 = path.get(jsonObject, String.class);
```

`JsonPath.parse()` 接受 JSONPath 表达式和以斜杠开头的 JSON Pointer。需要保留 Pointer 原始空白时使用 `JsonPointer.parse()`。固定表达式应解析一次，并在不同根对象之间复用解析后的路径。

## 查询 {#querying}

### Get、Find 与 Eval {#get-find-and-eval}

| API | 用途 | 结果 |
| --- | --- | --- |
| `getNode(root)` | 不做转换，读取单个位置 | 节点值或 `null` |
| `get(root, Type.class)` | 严格转换并读取单个值 | 指定类型的值或 `null` |
| `getAs(root, Type.class)` | 宽松转换并读取单个值 | 转换后的值 |
| `find(root, Type.class)` | 严格转换并收集匹配的位置 | `List<T>` |
| `findAs(root, Type.class)` | 宽松转换并收集匹配值 | `List<T>` |
| `eval(root, Type.class)` / `evalAs(root, Type.class)` | 求值并转换路径值或末尾函数结果 | 指定类型的结果 |
| `contains(root)` | 判断位置是否存在，即使值为 `null` | `boolean` |
| `hasNonNull(root)` | 判断位置存在且值非 null | `boolean` |

```java
String name = JsonPath.parse("$.name").get(user, String.class);

List<String> names = JsonPath.parse("$.friends[*].name")
        .find(user, String.class);

List<String> adults = JsonPath.parse("$.friends[?@.age >= 18].name")
        .find(user, String.class);

Integer count = JsonPath.parse("$.friends.count()")
        .eval(user, Integer.class);
```

单位置 getter 与存在性检查定位单个位置。通配符、联合、切片、后代及过滤选择使用 `find()` 或 `findAs()`；末尾函数使用 `eval()` 或 `evalAs()`。单位置路径也可使用 `find()`。

### 类型化访问 {#typed-access}

`get()`、`find()` 和 `eval()` 使用 SJF4J 严格转换；对应的 `As` 方法允许宽松转换。常见标量类型也提供专用 getter。例如文档将数字字段存为字符串时：

```java
JsonObject doc = JsonObject.of("age", "18");
JsonPath age = JsonPath.parse("$.age");

String text = age.getString(doc);    // "18"
Integer number = age.getAsInt(doc);  // 18
// age.getInt(doc) rejects the string value
```

单位置包含集合时，可使用 `getList(root, Element.class)` 或 `getMap(root, Value.class)`。宽松转换并不意味着忽略错误，不兼容的转换仍可能失败。共享转换语义参阅 [Modeling](/docs/modeling)。

### 缺失值与结果形态 {#missing-values-and-result-shape}

```java
JsonObject doc = JsonObject.of("name", null);
JsonPath name = JsonPath.parse("$.name");
JsonPath age = JsonPath.parse("$.age");

name.getNode(doc);             // null
name.contains(doc);            // true
name.hasNonNull(doc);          // false
age.contains(doc);             // false
age.getInt(doc, 0);             // 0
name.find(doc, Object.class);  // [null]
age.find(doc, Object.class);   // []
```

缺失位置和显式 null 在单位置读取时均返回 Java null。`contains()` 可区分两者；带默认值的 getter 在这两种情况下使用默认值，而不是在类型不兼容时使用默认值。`find()` 保留匹配到的 null，忽略缺失位置，始终返回列表。

`eval()` 将求值结果转换为请求类型。非函数多匹配路径在转换前产生列表；当目标不是集合或数组时，单元素列表可以被解包。若需要始终保留匹配数量，即使只有一个匹配，也应使用 `find()`。末尾函数具有自己的结果语义，参阅 [SJF4J 扩展](#sjf4j-extensions)。

Runtime Navigation 直接遍历 [Optional](/docs/modeling#optional) 的内部值。原始读取保留包装，类型化读取和带默认值的读取遵循其 JSON 语义。

## 修改 {#mutating}

路径写入原地修改现有根对象图，不替换根对象引用。

| 方法 | 行为 |
| --- | --- |
| `put()` | 最终父节点存在时写入，否则失败 |
| `putIfParentPresent()` | 最终父节点缺失或为 null 时跳过写入 |
| `ensurePut()` | 创建缺失的中间容器并写入 |
| `ensurePutIfAbsent()` | 按需创建容器，仅在目标缺失或为 null 时写入 |
| `compute()` | 为每个匹配的父节点计算写入值 |
| `add()` | 新增或覆盖对象成员，或插入数组元素 |
| `replace()` | 仅替换已经存在的目标 |
| `removeIfPresent()` | 删除可移除的成员或元素 |

### 创建缺失的容器 {#creating-missing-containers}

```java
JsonObject doc = new JsonObject();

JsonPath.parse("$.settings.theme").ensurePut(doc, "dark");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "en");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "zh");
// language remains "en"

JsonPath.parse("$.tags[+]").ensurePut(doc, "java");
JsonPath.parse("$.tags[+]").put(doc, "json");
// tags: ["java", "json"]
```

`put()` 不创建父节点，`ensurePut()` 则会创建。中间值缺失或为 null 时，可以根据 Java 声明类型和后续选择器创建容器。普通 POJO 属性必须可写，具体中间类型必须能够构造。根对象必须已存在，固定长度的 Java 数组不能扩容。

`ensurePutIfAbsent()` 将缺失与 null 视为不存在。已有非 null 值时不写入，并返回该值。追加选择器始终执行追加。

`ensurePut()` 也能创建 Optional 包裹的缺失容器，前提是外层属性可写且内部类型可构造。

### 替换、插入与删除 {#replacing-inserting-and-removing}

```java
JsonArray tags = JsonArray.of("java", "json");

JsonPath.parse("$[0]").put(tags, "jvm");
// ["jvm", "json"]

JsonPath.parse("$[0]").add(tags, "data");
// ["data", "jvm", "json"]

JsonPath.parse("$[-1]").removeIfPresent(tags);
// ["data", "jvm"]
```

对 List 类容器，`put()` 替换已有元素，或在下标等于长度时追加。`add()` 插入元素并将后续元素右移，不支持稀疏下标。`replace()` 要求位置已存在，包括值为 null 的位置。`removeIfPresent()` 跳过缺失的父节点及可移除但不存在的对象成员；数组下标越界仍可能失败。

声明的 POJO 属性不能删除；将可空属性设置为 null 是写入，不是删除。Java 数组只允许范围内替换，不支持插入或删除。Set 类容器不支持按位置插入或删除。模型修改规则参阅 [Modeling](/docs/modeling)。

带返回值的写入方法在目标支持时返回旧值。追加位置与普通 Runtime POJO 写入返回 null。因此，返回 null 不代表写入被跳过。

### 更新多个位置 {#updating-multiple-locations}

```java
int changed = JsonPath.parse("$.friends[*].age")
        .compute(user, (parent, current) -> Nodes.toInt(current) + 1);
```

`compute()` 回调接收匹配到的父节点与当前值，并将计算结果写回最终成员或下标；追加位置的当前值为 null。可以在最后的名称、下标或追加选择器之前使用通配符、联合、切片、后代或过滤选择器定位多个父节点。最终选择器本身不能是通配符或过滤器。返回值为写入次数，而非旧值集合。不会创建中间容器。

需要对整个补丁文档执行 RFC 6902 操作时，参阅 [Patching](/docs/patching)。

## 语法 {#syntax}

SJF4J 支持主要的 JSONPath 与 JSON Pointer 选择语法，以及明确列出的扩展。以下将标准语法和 SJF4J 特有行为分别说明。

### JSONPath {#jsonpath}

[JSONPath (RFC 9535)](https://www.rfc-editor.org/rfc/rfc9535.html) 表达式通常以 `$` 开头，通过组合选择器定位一个或多个节点。

#### 路径选择器 {#path-selectors}

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `$` | 根节点 | `$` |
| `$.name` | 点号属性选择 | `$.user.name` |
| `$['name']` | 方括号属性选择 | `$['user']['name']` |
| `$["first name"]` | 包含空格或特殊字符的属性名 | `$["first name"]` |
| `$[0]` | 数组下标（从 0 开始） | `$.users[0]` |
| `$[-1]` | 负下标，从末尾计数 | `$.users[-1]` |
| `$.*` 或 `$[*]` | 通配符，选择直接子节点 | `$.users[*].name` |
| `$..name` | 后代属性名选择 | `$..name` |
| `$..*` | 后代通配符 | `$..*` |
| `$..[0]` | 后代数组下标选择 | `$..[0]` |
| `$[0,2,4]` | 下标联合选择 | `$.users[0,2]` |
| `$['name','age']` | 属性名联合选择 | `$.user['name','age']` |
| `$[1:4]` | 切片：包含起点，不包含终点 | `$.users[1:4]` |
| `$[:3]` | 从开头截取 | `$.users[:3]` |
| `$[2:]` | 截取到末尾 | `$.users[2:]` |
| `$[::2]` | 正步长切片 | `$.users[::2]` |
| `$[::-1]` | 负步长切片（反向） | `$.users[::-1]` |
| `$[?expression]` | 过滤选择器 | `$.users[?@.active == true]` |

方括号联合选择可以混用属性名、下标和切片，例如在兼容容器上使用 `$[1,'name',2:5]`。联合选择保留选择器顺序，也可能产生重复结果。

切片形式为 `[start:end:step]`。边界可以省略；负边界从末尾计算；步长不能为零。切片边界使用 RFC 规定的 I-JSON 整数范围，单个数组下标则受内部下标表示范围限制。

当属性名包含点、空格或方括号等特殊字符时，应使用带引号的方括号选择器，避免歧义。

#### 过滤表达式 {#filter-expressions}

`[?expression]` 会选出表达式结果为真的数组元素或对象成员。

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `@` | 当前候选节点 | `@.age` |
| `$` | 文档根节点 | `$.minimumAge` |
| `@.field` | 相对路径 | `@.profile.city` |
| `@.field` | 布尔上下文中的存在性检查 | `?@.email` |
| `==`、`!=` | 相等 / 不相等 | `?@.status == 'active'` |
| `<`、`<=`、`>`、`>=` | 有序比较 | `?@.age >= 18` |
| `&&` | 逻辑与 | `?@.active == true && @.age >= 18` |
| `\|\|` | 逻辑或 | `?@.vip == true \|\| @.score >= 90` |
| `!` | 逻辑非 | `?!@.email` |
| `( ... )` | 分组 | `?(@.age >= 18 \|\| @.vip == true) && @.active == true` |
| `null`、`true`、`false` | 字面量 | `?@.enabled == true` |
| `'text'`、`"text"` | 字符串字面量 | `?@.role == 'admin'` |
| `42`、`-2.5` | 数字字面量 | `?@.price < 42` |
| `match(...)`、`search(...)` | 标准正则函数 | `?match(@.name, 'A.*')` |

问号 `?` 位于方括号内部，例如：

```java
JsonPath.parse("$.users[?@.age >= 18]");
JsonPath.parse("$.users[?(@.vip == true || @.age >= 18) && @.active == true]");
JsonPath.parse("$.users[?@.age >= $.minimumAge]");
JsonPath.parse("$.users[?match(@.name, 'A.*')]");
```

逻辑优先级依次为 `!`、`&&`、`||`，可以通过括号明确分组。过滤操作数可包含路径引用、字面量和函数调用。

**缺失不等于 null。** 路径不存在和路径存在但值为 null 是不同情况。存在性测试只判断节点是否存在，即使值为 null 也算存在。直接比较要求操作数是单值，除非通过末尾函数把多匹配结果归约为标量。

例如，以下查询区分存在性、null 与 Boolean 值：

```java
JsonArray users = JsonArray.of(
        JsonObject.of("active", true),
        JsonObject.of("active", false),
        JsonObject.of("active", null),
        new JsonObject());

JsonPath.parse("$[?@.active]").find(users, Object.class).size();          // 3
JsonPath.parse("$[?@.active == true]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?@.active == null]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?!@.active]").find(users, Object.class).size();         // 1
```

路径表达式不会自动判断 Boolean 属性的真假。应显式与 true 或 false 比较。声明的可读 POJO 属性即使为 null，也遵循同样的存在性规则。

#### 标准函数（RFC 9535） {#standard-functions-rfc-9535}

| 函数 | 用途 | 示例 |
| --- | --- | --- |
| `length(value)` | 字符串、数组或对象的长度 | `length(@.name)` |
| `count(input)` | 求值得到的类数组输入的大小 | `count(@.tags)` |
| `match(text, pattern)` | 整个字符串匹配正则 | `match(@.name, 'A.*')` |
| `search(text, pattern)` | 字符串子串正则搜索 | `search(@.name, 'Ann')` |
| `value(nodes)` | 返回 SJF4J 求值得到的输入值 | `value(@.age)` |

上面的标准形式在**过滤表达式内部**使用。SJF4J 函数接收求值后的值，而不是 RFC 定义的节点列表对象。`count()` 接受类数组值，`value()` 原样返回输入；这些行为并非严格的 RFC 节点列表语义。`length()` 对字符串使用 Java 长度（UTF-16 Code Unit）。`match()` 与 `search()` 使用 Java `Pattern` 语义，**并非严格的 [RFC 9485 I-Regexp](https://www.rfc-editor.org/rfc/rfc9485.html)**。`match()` 要求全字符串匹配，`search()` 只要求匹配子串。

所有正则操作默认启用 Guard。参阅[正则安全](#regex-safety)。

SJF4J 也支持点号形式的末尾函数，具体运行时语义见下文。

#### SJF4J 扩展 {#sjf4j-extensions}

以下是 SJF4J 扩展或便捷语法，不属于可移植的 RFC 9535 JSONPath 语法。

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `in`、`nin` | 包含 / 不包含 | `$.users[?@.role in ['admin','editor']]` |
| `=~` | 正则匹配运算符 | `$.users[?@.name =~ /^A/i]` |
| `/pattern/flags` | 配合 `=~` 的正则字面量 | `/^test/i` |
| `[+]` | 写入时的追加位置 | `$.tags[+]` |
| `@` 作为路径起点 | 当前节点路径，主要用于过滤 | `@.name` |
| 省略根节点 | 从根节点解析相对形式的表达式 | `name` |
| `.function()` | 末尾函数求值 | `$.prices.sum()` |

`=~` 执行 Java 正则子串搜索，并在解析路径时编译正则字面量。相比之下，`match()` 与 `search()` 也可接受动态求值的正则参数，例如 `match(@.name, @.pattern)`、`search(@.name, $.pattern)`；动态 Pattern 在求值时编译，常量 Pattern 则只编译一次。

正则字面量支持 `i`（不区分大小写）、`m`（多行）、`s`（dotall）、`u`（Unicode 大小写）标志。`g` 被接受，但不会产生效果。`in` 和 `nin` 接受数组表达式，包括数组字面量。

**内置末尾函数**

| 函数 | 输入 / 行为 | 示例 |
| --- | --- | --- |
| `length()` | 字符串长度或对象/数组大小 | `$.name.length()` |
| `count()` | 类数组结果的大小 | `$.users.count()` |
| `match(pattern)` | 整个字符串的 Java 正则匹配 | `$.name.match('A.*')` |
| `search(pattern)` | Java 正则子串搜索 | `$.name.search('Ann')` |
| `value()` | 返回输入值 | `$.name.value()` |
| `sum()` | 数字数组求和 | `$.prices.sum()` |
| `min()` | 数字数组最小值 | `$.prices.min()` |
| `max()` | 数字数组最大值 | `$.prices.max()` |
| `avg()` | 数字数组平均值 | `$.prices.avg()` |
| `stddev()` | 总体标准差 | `$.prices.stddev()` |
| `first()` | 数组首元素 | `$.users.first()` |
| `last()` | 数组末元素 | `$.users.last()` |

末尾函数使用 `eval()` 或 `evalAs()`。单位置前缀将选中的值传给函数；多匹配前缀在有多个匹配时传入列表，只有一个匹配时传入该值，没有匹配时直接返回 null，不调用函数。若需要准确统计匹配节点数，使用 `find(root, Object.class).size()`；若需要统计数组元素数，使用 `$.users.count()`。数值聚合跳过 null 元素，使用 double 运算，不兼容元素可能导致失败。空数组的 sum 为零；没有数值时，`min()`、`max()`、`avg()` 与 `stddev()` 返回 null。

可以通过 `FunctionRegistry` 注册自定义函数：

```java
FunctionRegistry.register(
        new FunctionRegistry.FunctionDescriptor(
                "twice",
                (target, args) -> ((Number) target).intValue() * 2
        )
);

Integer result = JsonPath.parse("$.age.twice()")
        .eval(user, Integer.class);
```

函数注册在 JVM 内全局生效。函数名称必须唯一，重复注册已有名称会失败。回调接收选中的目标与额外参数；参数数组应视为只读。相同函数也可用于过滤，例如 `$.users[?twice(@.age) >= 36]`。

方法参数占位符参阅[路径参数](#path-parameters)。

### JSON Pointer {#json-pointer}

[JSON Pointer (RFC 6901)](https://www.rfc-editor.org/rfc/rfc6901.html) 通过斜杠分隔的引用 token 定位**单个位置**，不支持通配符、过滤器或切片。

#### Pointer token 与转义 {#pointer-tokens-and-escaping}

| 语法 | 含义 |
| --- | --- |
| `""` | 根文档（空 Pointer） |
| `/name` | 名为 `name` 的对象成员 |
| `/users/0/name` | 经数组下标 `0` 访问嵌套成员 |
| `/` | 名称为空字符串的成员 |
| `/a~1b` | 名为 `a/b` 的成员 |
| `/m~0n` | 名为 `m~n` 的成员 |
| `/items/-` | 写入时的数组追加位置 |
| `/0` | 对象属性 `"0"` 或数组下标 `0`，取决于父节点类型 |

转义按 token 处理：

| 属性名中的字符 | Pointer 编码 |
| --- | --- |
| `~` | `~0` |
| `/` | `~1` |

例如成员名 `a~/b` 应表示为 `/a~0~1b`，无效的 `~` 转义序列会被拒绝。

```java
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String name = pointer.get(user, String.class);
pointer.put(user, "Alice");

JsonPointer.parse("/items/-").add(user, "new item");
```

当父节点是数组时，规范化的非负整数 token（在 32 位下标范围内，且除 `0` 外不能有前导零）作为数组下标；当父节点是对象时，它仍是属性名。`/01` 这样的 token 是成员名，不是数组下标。

末尾 `-` token 在可写数组中表示追加位置，并不是可读取的数组元素；在对象中它可以表示名为 `"-"` 的成员。非末尾的 `-` 被当作普通成员名。

`JsonPointer.parse("")` 选择根节点；`JsonPointer.parse("/")` 选择空名称成员。与 `JsonPath.parse()` 不同，`JsonPointer.parse()` 不会去掉首尾空白，因为空白可能是 token 的一部分。

RFC 6901 还定义了以 `#` 开头的 URI fragment 表示。但 `JsonPointer.parse()` 只接受普通 Pointer 形式（`""` 或以 `/` 开头的字符串），**不接受 `#...` 形式**。

#### JSONPath 与 Pointer 互操作 {#jsonpath-and-pointer-interoperability}

```java
JsonPath path = JsonPath.parse("/users/0/name");
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String expr = path.toExpr();             // $.users[0].name
String ptr = pointer.toExpr();           // /users/0/name
String converted = JsonPath.parse("$.users[0].name").toPointerExpr();
```

`JsonPath.parse()` 会将斜杠开头的输入识别为 Pointer。`JsonPath.toExpr()` 生成 JSONPath 语法，`JsonPointer.toExpr()` 生成 Pointer 语法。`toPointerExpr()` 仅适用于可表示的单位置路径；通配符、过滤器、联合、切片及后代选择不能表示为 JSON Pointer。注意数字 Pointer Token 可以表示对象属性名或数组下标，而普通 JSONPath 下标选择器定位数组元素；语法转换并不保证在所有模型上语义相同。

## 正则安全 {#regex-safety}

JSONPath 的 `=~`、`match()` 和 `search()` 默认使用 `RegexEngine.DEFAULT`，启用 `RegexGuard.DEFAULT`。安全拒绝抛出 `RegexRejectedException`。对于非法或不支持的正则，`=~` 抛出 `RegexCompileException`，而 `match()` 和 `search()` 返回 `false`。

Runtime 路径的常量正则在解析时编译一次；动态正则在求值时检查并编译。

Runtime Path 可显式指定 Engine：

```java
RegexEngine engine = RegexEngine.JDK_ENGINE; // Unguarded; trusted patterns only
JsonPath path = JsonPath.parse("$.users[?@.name =~ /^A/i]", engine);
```

防护规则及局限性参阅[正则安全](./validating#regex-safety)，RE2/J 示例参阅[自定义正则引擎](./validating#custom-regex-engines)。

## NodeStream {#nodestream}

`NodeStream` 将 OBNT 值上的导航与 Java Stream 风格的处理结合起来。基于路径的操作可以为每个元素读取单个值，也可以展开多个匹配结果。

```java
List<String> names = NodeStream.of(user)
        .findByPath("$.friends[*].name", String.class)
        .filter(name -> name.length() > 3)
        .distinct()
        .toList();
```

| 方法 | 行为 |
| --- | --- |
| `getByPath()` / `asByPath()` | 将每个输入映射到单个路径值 |
| `findByPath()` / `findAsByPath()` | 展开每个输入匹配到的所有节点 |
| `evalByPath()` / `evalAsByPath()` | 求值并展开列表结果 |
| `filter()`、`map()`、`distinct()`、`sorted()` | 标准流式转换 |
| `toList()`、`count()`、`collect()` | 终止操作 |

每个 `NodeStream` 都包装了一个只能使用一次的 Java Stream；终止操作会消费它。`NodeStream.of(list)` 遍历 List 元素，`NodeStream.of((Object) list)` 将整个 List 作为一个根对象。单位置操作为每个输入保留一个结果（缺失路径返回 null）；`findByPath()` 展开匹配结果并保留匹配到的 null。`evalByPath()` 展开 List 结果并跳过 null 求值结果。

## Compiled Navigation {#compiled-navigation}

对于构建时已知的路径，`@CompiledNavigator` 生成专用 Java 实现。直接属性访问和受支持的遍历可以避免重复解释表达式。

针对自己的模型定义接口。这里 `User` 包含 `name`、`List<Friend> friends`、`Settings settings` 和 `Map<String, String> labels`；`Friend` 包含 `name` 与 `age`，`Settings` 包含可写的 `theme`。

```java
@CompiledNavigator
interface UserNavigator {

    @GetByPath("$.name")
    String name(User user);

    @GetByPath("$.friends[{index}].name")
    String friendName(User user, int index);

    @GetByPath("$.labels[{key}]")
    String label(User user, String key);

    @PutByPath("$.friends[{index}].name")
    void renameFriend(User user, int index, String value);

    @FindByPath("$.friends[*].name")
    List<String> friendNames(User user);

    @FindByPath("$.friends[?@.age >= 18].name")
    List<String> adultNames(User user);

    @EnsurePutByPath("$.settings.theme")
    void setTheme(User user, String value);
}
```

创建并复用生成的实现：

```java
UserNavigator nav = CompiledInstances.create(UserNavigator.class);

String name = nav.name(user);
String friend = nav.friendName(user, 0);
List<String> adults = nav.adultNames(user);

nav.renameFriend(user, 0, "Alice");
nav.setTheme(user, "dark");
```

### 支持的操作 {#supported-operations}

| 注解 | 行为 |
| --- | --- |
| `@GetByPath` | 读取单个目标 |
| `@FindByPath` | 多目标查询，返回 `List<T>` |
| `@PutByPath` | 父节点存在时写入 |
| `@PutIfParentPresentByPath` | 父节点缺失时跳过写入 |
| `@EnsurePutByPath` | 创建缺失的中间容器并写入 |
| `@EnsurePutIfAbsentByPath` | 按需创建父节点，仅在目标缺失或为 null 时写入 |

### 路径参数 {#path-parameters}

根对象是方法的第一个参数。单位置读取与写入方法中的路径占位符按名称引用方法参数，例如上例的 `{index}` 与 `{key}`。数组下标使用 int 参数，对象成员使用 String 参数。写入方法的最后一个参数为新值。每个路径占位符必须匹配方法参数，多余的未使用参数会被拒绝。

路径本身在编译期固定。`@FindByPath` 只接受根对象，不支持路径占位符。占位符不是通用 Runtime JSONPath 变量。

### 读取与写入 {#compiled-reads-and-writes}

`@GetByPath` 和写入注解要求非根节点的单位置路径；`@FindByPath` 支持通配符、切片、联合、后代与过滤选择，以及受支持的嵌套组合。生成的 getter 对缺失路径在返回类型为引用类型时返回 null；基本类型不能表示缺失值。

写入方法可以返回 void。带返回值的写入在可取得旧值时返回旧值；追加写入返回 null。`@PutIfParentPresentByPath` 跳过缺失的父节点，`@EnsurePutIfAbsentByPath` 跳过写入时返回已有非 null 值。可能返回 null 的操作应使用引用类型或 void 作为返回类型。Ensure 操作不能创建根对象或扩容固定长度的 Java 数组。共享路径更新规则参阅[修改](#mutating)。

### 编译与回退 {#compilation-and-fallback}

Node Navigation 的 Compiled 执行**不会将整条路径委托给运行时求值器**。支持的属性、下标、通配符、切片、联合与递归后代遍历会生成 Java 代码。

对于 Node Navigation，默认 `fallback = false`。设置 `@CompiledNavigator(fallback = true)` 后，不支持的 `@FindByPath` 过滤谓词可以使用 Runtime 求值，外围遍历仍使用生成代码。这不是整条路径的 Fallback。不支持的路径操作或无效声明仍会在编译期失败。序列化输入的 fallback 使用不同的局部物化机制，参阅 [Streaming Navigation](#streaming-navigation)。

在接口中声明自定义 ValueCodec、ExternalNode 和 RegexEngine 字段。例如，使用 RE2/J 作为路径正则引擎：

```java
@CompiledNavigator
public interface UserNavigator {
    RegexEngine ENGINE = new Re2jRegexEngine();

    @FindByPath("$.users[?@.name =~ /^A/i]")
    List<Object> findUsers(Object root);
}
```

扩展作用域与回退规则参阅 [Compiled APIs](/docs/compiled#extension-scope)，注解处理器配置参阅 [Installation](/docs/installation)。

## Streaming Navigation {#streaming-navigation}

Streaming Navigation 直接对序列化 JSON 或 YAML 输入执行编译后的路径。它会跳过未选中的子树，只绑定选中的值，无须构建完整文档树。它与 Compiled Navigation 共用 `@CompiledNavigator` 注解，但采用独立的流式执行路径。

### 输入类型与基本用法

方法的第一个参数决定该操作是否导航序列化输入。String 和 byte 数组可能是普通 Java 值，因此必须使用 `@Input` 明确标记。Reader 和 InputStream 会自动选择 Streaming Navigation，也可以显式添加 `@Input`。

| 输入类型 | `@Input` |
| --- | --- |
| `String` | 必须 |
| `byte[]` | 必须 |
| `Reader` | 可选 |
| `InputStream` | 可选 |

```java
@CompiledNavigator(backend = Backend.JACKSON2)
interface UserInputNavigator {

    @GetByPath("$.users[2].name")
    String name(@Input String json);

    @GetByPath("$.users[2]")
    User user(Reader reader);

    @FindByPath("$.users[*].name")
    List<String> names(@Input byte[] json);
}
```

格式默认为 JSON，Backend 默认为 AUTO。通过 `@CompiledNavigator` 配置；Backend 会与所选格式一起解析。支持 JSON 和 YAML，其中 YAML 使用 SnakeYAML 事件解析器。这些配置只应用于序列化输入方法，不影响 Node Navigation。

### 流式选择器

Streaming Get 和 Find 可以直接执行以下选择器：

| 操作 | 直接流式支持 |
| --- | --- |
| Get | Name、非负下标、String/int 路径参数，以及非根 JSON Pointer |
| Find | Name、非负下标、Wildcard、正向 Slice，以及单目标 JSON Pointer |

Find 选择器按输入遍历顺序组合。正向 Slice 的边界必须为非负数，步长必须为正数。根路径 Find（`---
title: "对象导航"
description: "使用 JSONPath、JSON Pointer、NodeStream 和 Compiled Navigation 查询、修改 Java 对象。"
translationSourceSha: "5153900dbd441a882286ce75dd850a6d19330638"
---

# 对象导航 {#navigating}

SJF4J 将 **JSONPath (RFC 9535)** 和 **JSON Pointer (RFC 6901)** 应用于 Java 对象及序列化输入。Runtime Navigation 和 Compiled Navigation 操作受支持的 OBNT 模型；Streaming Navigation 则直接对序列化 JSON 或 YAML 执行路径查询，无须先构建完整文档树。

动态表达式使用 Runtime Navigation；针对 Java 对象和 OBNT Node 的构建期固定路径使用 Compiled Navigation；直接导航序列化输入则使用 Streaming Navigation。Compiled Navigation 与 Streaming Navigation 共用 `@CompiledNavigator` 声明入口，但采用不同的执行模型。

## Runtime Navigation {#runtime-navigation}

解析一次路径，即可在不同对象表示之间复用：

```java
JsonPath path = JsonPath.parse("$.address.city");

String city1 = path.get(user, String.class);
String city2 = path.get(map, String.class);
String city3 = path.get(jsonObject, String.class);
```

`JsonPath.parse()` 接受 JSONPath 表达式和以斜杠开头的 JSON Pointer。需要保留 Pointer 原始空白时使用 `JsonPointer.parse()`。固定表达式应解析一次，并在不同根对象之间复用解析后的路径。

## 查询 {#querying}

### Get、Find 与 Eval {#get-find-and-eval}

| API | 用途 | 结果 |
| --- | --- | --- |
| `getNode(root)` | 不做转换，读取单个位置 | 节点值或 `null` |
| `get(root, Type.class)` | 严格转换并读取单个值 | 指定类型的值或 `null` |
| `getAs(root, Type.class)` | 宽松转换并读取单个值 | 转换后的值 |
| `find(root, Type.class)` | 严格转换并收集匹配的位置 | `List<T>` |
| `findAs(root, Type.class)` | 宽松转换并收集匹配值 | `List<T>` |
| `eval(root, Type.class)` / `evalAs(root, Type.class)` | 求值并转换路径值或末尾函数结果 | 指定类型的结果 |
| `contains(root)` | 判断位置是否存在，即使值为 `null` | `boolean` |
| `hasNonNull(root)` | 判断位置存在且值非 null | `boolean` |

```java
String name = JsonPath.parse("$.name").get(user, String.class);

List<String> names = JsonPath.parse("$.friends[*].name")
        .find(user, String.class);

List<String> adults = JsonPath.parse("$.friends[?@.age >= 18].name")
        .find(user, String.class);

Integer count = JsonPath.parse("$.friends.count()")
        .eval(user, Integer.class);
```

单位置 getter 与存在性检查定位单个位置。通配符、联合、切片、后代及过滤选择使用 `find()` 或 `findAs()`；末尾函数使用 `eval()` 或 `evalAs()`。单位置路径也可使用 `find()`。

### 类型化访问 {#typed-access}

`get()`、`find()` 和 `eval()` 使用 SJF4J 严格转换；对应的 `As` 方法允许宽松转换。常见标量类型也提供专用 getter。例如文档将数字字段存为字符串时：

```java
JsonObject doc = JsonObject.of("age", "18");
JsonPath age = JsonPath.parse("$.age");

String text = age.getString(doc);    // "18"
Integer number = age.getAsInt(doc);  // 18
// age.getInt(doc) rejects the string value
```

单位置包含集合时，可使用 `getList(root, Element.class)` 或 `getMap(root, Value.class)`。宽松转换并不意味着忽略错误，不兼容的转换仍可能失败。共享转换语义参阅 [Modeling](/docs/modeling)。

### 缺失值与结果形态 {#missing-values-and-result-shape}

```java
JsonObject doc = JsonObject.of("name", null);
JsonPath name = JsonPath.parse("$.name");
JsonPath age = JsonPath.parse("$.age");

name.getNode(doc);             // null
name.contains(doc);            // true
name.hasNonNull(doc);          // false
age.contains(doc);             // false
age.getInt(doc, 0);             // 0
name.find(doc, Object.class);  // [null]
age.find(doc, Object.class);   // []
```

缺失位置和显式 null 在单位置读取时均返回 Java null。`contains()` 可区分两者；带默认值的 getter 在这两种情况下使用默认值，而不是在类型不兼容时使用默认值。`find()` 保留匹配到的 null，忽略缺失位置，始终返回列表。

`eval()` 将求值结果转换为请求类型。非函数多匹配路径在转换前产生列表；当目标不是集合或数组时，单元素列表可以被解包。若需要始终保留匹配数量，即使只有一个匹配，也应使用 `find()`。末尾函数具有自己的结果语义，参阅 [SJF4J 扩展](#sjf4j-extensions)。

Runtime Navigation 直接遍历 [Optional](/docs/modeling#optional) 的内部值。原始读取保留包装，类型化读取和带默认值的读取遵循其 JSON 语义。

## 修改 {#mutating}

路径写入原地修改现有根对象图，不替换根对象引用。

| 方法 | 行为 |
| --- | --- |
| `put()` | 最终父节点存在时写入，否则失败 |
| `putIfParentPresent()` | 最终父节点缺失或为 null 时跳过写入 |
| `ensurePut()` | 创建缺失的中间容器并写入 |
| `ensurePutIfAbsent()` | 按需创建容器，仅在目标缺失或为 null 时写入 |
| `compute()` | 为每个匹配的父节点计算写入值 |
| `add()` | 新增或覆盖对象成员，或插入数组元素 |
| `replace()` | 仅替换已经存在的目标 |
| `removeIfPresent()` | 删除可移除的成员或元素 |

### 创建缺失的容器 {#creating-missing-containers}

```java
JsonObject doc = new JsonObject();

JsonPath.parse("$.settings.theme").ensurePut(doc, "dark");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "en");
JsonPath.parse("$.settings.language").ensurePutIfAbsent(doc, "zh");
// language remains "en"

JsonPath.parse("$.tags[+]").ensurePut(doc, "java");
JsonPath.parse("$.tags[+]").put(doc, "json");
// tags: ["java", "json"]
```

`put()` 不创建父节点，`ensurePut()` 则会创建。中间值缺失或为 null 时，可以根据 Java 声明类型和后续选择器创建容器。普通 POJO 属性必须可写，具体中间类型必须能够构造。根对象必须已存在，固定长度的 Java 数组不能扩容。

`ensurePutIfAbsent()` 将缺失与 null 视为不存在。已有非 null 值时不写入，并返回该值。追加选择器始终执行追加。

`ensurePut()` 也能创建 Optional 包裹的缺失容器，前提是外层属性可写且内部类型可构造。

### 替换、插入与删除 {#replacing-inserting-and-removing}

```java
JsonArray tags = JsonArray.of("java", "json");

JsonPath.parse("$[0]").put(tags, "jvm");
// ["jvm", "json"]

JsonPath.parse("$[0]").add(tags, "data");
// ["data", "jvm", "json"]

JsonPath.parse("$[-1]").removeIfPresent(tags);
// ["data", "jvm"]
```

对 List 类容器，`put()` 替换已有元素，或在下标等于长度时追加。`add()` 插入元素并将后续元素右移，不支持稀疏下标。`replace()` 要求位置已存在，包括值为 null 的位置。`removeIfPresent()` 跳过缺失的父节点及可移除但不存在的对象成员；数组下标越界仍可能失败。

声明的 POJO 属性不能删除；将可空属性设置为 null 是写入，不是删除。Java 数组只允许范围内替换，不支持插入或删除。Set 类容器不支持按位置插入或删除。模型修改规则参阅 [Modeling](/docs/modeling)。

带返回值的写入方法在目标支持时返回旧值。追加位置与普通 Runtime POJO 写入返回 null。因此，返回 null 不代表写入被跳过。

### 更新多个位置 {#updating-multiple-locations}

```java
int changed = JsonPath.parse("$.friends[*].age")
        .compute(user, (parent, current) -> Nodes.toInt(current) + 1);
```

`compute()` 回调接收匹配到的父节点与当前值，并将计算结果写回最终成员或下标；追加位置的当前值为 null。可以在最后的名称、下标或追加选择器之前使用通配符、联合、切片、后代或过滤选择器定位多个父节点。最终选择器本身不能是通配符或过滤器。返回值为写入次数，而非旧值集合。不会创建中间容器。

需要对整个补丁文档执行 RFC 6902 操作时，参阅 [Patching](/docs/patching)。

## 语法 {#syntax}

SJF4J 支持主要的 JSONPath 与 JSON Pointer 选择语法，以及明确列出的扩展。以下将标准语法和 SJF4J 特有行为分别说明。

### JSONPath {#jsonpath}

[JSONPath (RFC 9535)](https://www.rfc-editor.org/rfc/rfc9535.html) 表达式通常以 `$` 开头，通过组合选择器定位一个或多个节点。

#### 路径选择器 {#path-selectors}

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `$` | 根节点 | `$` |
| `$.name` | 点号属性选择 | `$.user.name` |
| `$['name']` | 方括号属性选择 | `$['user']['name']` |
| `$["first name"]` | 包含空格或特殊字符的属性名 | `$["first name"]` |
| `$[0]` | 数组下标（从 0 开始） | `$.users[0]` |
| `$[-1]` | 负下标，从末尾计数 | `$.users[-1]` |
| `$.*` 或 `$[*]` | 通配符，选择直接子节点 | `$.users[*].name` |
| `$..name` | 后代属性名选择 | `$..name` |
| `$..*` | 后代通配符 | `$..*` |
| `$..[0]` | 后代数组下标选择 | `$..[0]` |
| `$[0,2,4]` | 下标联合选择 | `$.users[0,2]` |
| `$['name','age']` | 属性名联合选择 | `$.user['name','age']` |
| `$[1:4]` | 切片：包含起点，不包含终点 | `$.users[1:4]` |
| `$[:3]` | 从开头截取 | `$.users[:3]` |
| `$[2:]` | 截取到末尾 | `$.users[2:]` |
| `$[::2]` | 正步长切片 | `$.users[::2]` |
| `$[::-1]` | 负步长切片（反向） | `$.users[::-1]` |
| `$[?expression]` | 过滤选择器 | `$.users[?@.active == true]` |

方括号联合选择可以混用属性名、下标和切片，例如在兼容容器上使用 `$[1,'name',2:5]`。联合选择保留选择器顺序，也可能产生重复结果。

切片形式为 `[start:end:step]`。边界可以省略；负边界从末尾计算；步长不能为零。切片边界使用 RFC 规定的 I-JSON 整数范围，单个数组下标则受内部下标表示范围限制。

当属性名包含点、空格或方括号等特殊字符时，应使用带引号的方括号选择器，避免歧义。

#### 过滤表达式 {#filter-expressions}

`[?expression]` 会选出表达式结果为真的数组元素或对象成员。

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `@` | 当前候选节点 | `@.age` |
| `$` | 文档根节点 | `$.minimumAge` |
| `@.field` | 相对路径 | `@.profile.city` |
| `@.field` | 布尔上下文中的存在性检查 | `?@.email` |
| `==`、`!=` | 相等 / 不相等 | `?@.status == 'active'` |
| `<`、`<=`、`>`、`>=` | 有序比较 | `?@.age >= 18` |
| `&&` | 逻辑与 | `?@.active == true && @.age >= 18` |
| `\|\|` | 逻辑或 | `?@.vip == true \|\| @.score >= 90` |
| `!` | 逻辑非 | `?!@.email` |
| `( ... )` | 分组 | `?(@.age >= 18 \|\| @.vip == true) && @.active == true` |
| `null`、`true`、`false` | 字面量 | `?@.enabled == true` |
| `'text'`、`"text"` | 字符串字面量 | `?@.role == 'admin'` |
| `42`、`-2.5` | 数字字面量 | `?@.price < 42` |
| `match(...)`、`search(...)` | 标准正则函数 | `?match(@.name, 'A.*')` |

问号 `?` 位于方括号内部，例如：

```java
JsonPath.parse("$.users[?@.age >= 18]");
JsonPath.parse("$.users[?(@.vip == true || @.age >= 18) && @.active == true]");
JsonPath.parse("$.users[?@.age >= $.minimumAge]");
JsonPath.parse("$.users[?match(@.name, 'A.*')]");
```

逻辑优先级依次为 `!`、`&&`、`||`，可以通过括号明确分组。过滤操作数可包含路径引用、字面量和函数调用。

**缺失不等于 null。** 路径不存在和路径存在但值为 null 是不同情况。存在性测试只判断节点是否存在，即使值为 null 也算存在。直接比较要求操作数是单值，除非通过末尾函数把多匹配结果归约为标量。

例如，以下查询区分存在性、null 与 Boolean 值：

```java
JsonArray users = JsonArray.of(
        JsonObject.of("active", true),
        JsonObject.of("active", false),
        JsonObject.of("active", null),
        new JsonObject());

JsonPath.parse("$[?@.active]").find(users, Object.class).size();          // 3
JsonPath.parse("$[?@.active == true]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?@.active == null]").find(users, Object.class).size();  // 1
JsonPath.parse("$[?!@.active]").find(users, Object.class).size();         // 1
```

路径表达式不会自动判断 Boolean 属性的真假。应显式与 true 或 false 比较。声明的可读 POJO 属性即使为 null，也遵循同样的存在性规则。

#### 标准函数（RFC 9535） {#standard-functions-rfc-9535}

| 函数 | 用途 | 示例 |
| --- | --- | --- |
| `length(value)` | 字符串、数组或对象的长度 | `length(@.name)` |
| `count(input)` | 求值得到的类数组输入的大小 | `count(@.tags)` |
| `match(text, pattern)` | 整个字符串匹配正则 | `match(@.name, 'A.*')` |
| `search(text, pattern)` | 字符串子串正则搜索 | `search(@.name, 'Ann')` |
| `value(nodes)` | 返回 SJF4J 求值得到的输入值 | `value(@.age)` |

上面的标准形式在**过滤表达式内部**使用。SJF4J 函数接收求值后的值，而不是 RFC 定义的节点列表对象。`count()` 接受类数组值，`value()` 原样返回输入；这些行为并非严格的 RFC 节点列表语义。`length()` 对字符串使用 Java 长度（UTF-16 Code Unit）。`match()` 与 `search()` 使用 Java `Pattern` 语义，**并非严格的 [RFC 9485 I-Regexp](https://www.rfc-editor.org/rfc/rfc9485.html)**。`match()` 要求全字符串匹配，`search()` 只要求匹配子串。

所有正则操作默认启用 Guard。参阅[正则安全](#regex-safety)。

SJF4J 也支持点号形式的末尾函数，具体运行时语义见下文。

#### SJF4J 扩展 {#sjf4j-extensions}

以下是 SJF4J 扩展或便捷语法，不属于可移植的 RFC 9535 JSONPath 语法。

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `in`、`nin` | 包含 / 不包含 | `$.users[?@.role in ['admin','editor']]` |
| `=~` | 正则匹配运算符 | `$.users[?@.name =~ /^A/i]` |
| `/pattern/flags` | 配合 `=~` 的正则字面量 | `/^test/i` |
| `[+]` | 写入时的追加位置 | `$.tags[+]` |
| `@` 作为路径起点 | 当前节点路径，主要用于过滤 | `@.name` |
| 省略根节点 | 从根节点解析相对形式的表达式 | `name` |
| `.function()` | 末尾函数求值 | `$.prices.sum()` |

`=~` 执行 Java 正则子串搜索，并在解析路径时编译正则字面量。相比之下，`match()` 与 `search()` 也可接受动态求值的正则参数，例如 `match(@.name, @.pattern)`、`search(@.name, $.pattern)`；动态 Pattern 在求值时编译，常量 Pattern 则只编译一次。

正则字面量支持 `i`（不区分大小写）、`m`（多行）、`s`（dotall）、`u`（Unicode 大小写）标志。`g` 被接受，但不会产生效果。`in` 和 `nin` 接受数组表达式，包括数组字面量。

**内置末尾函数**

| 函数 | 输入 / 行为 | 示例 |
| --- | --- | --- |
| `length()` | 字符串长度或对象/数组大小 | `$.name.length()` |
| `count()` | 类数组结果的大小 | `$.users.count()` |
| `match(pattern)` | 整个字符串的 Java 正则匹配 | `$.name.match('A.*')` |
| `search(pattern)` | Java 正则子串搜索 | `$.name.search('Ann')` |
| `value()` | 返回输入值 | `$.name.value()` |
| `sum()` | 数字数组求和 | `$.prices.sum()` |
| `min()` | 数字数组最小值 | `$.prices.min()` |
| `max()` | 数字数组最大值 | `$.prices.max()` |
| `avg()` | 数字数组平均值 | `$.prices.avg()` |
| `stddev()` | 总体标准差 | `$.prices.stddev()` |
| `first()` | 数组首元素 | `$.users.first()` |
| `last()` | 数组末元素 | `$.users.last()` |

末尾函数使用 `eval()` 或 `evalAs()`。单位置前缀将选中的值传给函数；多匹配前缀在有多个匹配时传入列表，只有一个匹配时传入该值，没有匹配时直接返回 null，不调用函数。若需要准确统计匹配节点数，使用 `find(root, Object.class).size()`；若需要统计数组元素数，使用 `$.users.count()`。数值聚合跳过 null 元素，使用 double 运算，不兼容元素可能导致失败。空数组的 sum 为零；没有数值时，`min()`、`max()`、`avg()` 与 `stddev()` 返回 null。

可以通过 `FunctionRegistry` 注册自定义函数：

```java
FunctionRegistry.register(
        new FunctionRegistry.FunctionDescriptor(
                "twice",
                (target, args) -> ((Number) target).intValue() * 2
        )
);

Integer result = JsonPath.parse("$.age.twice()")
        .eval(user, Integer.class);
```

函数注册在 JVM 内全局生效。函数名称必须唯一，重复注册已有名称会失败。回调接收选中的目标与额外参数；参数数组应视为只读。相同函数也可用于过滤，例如 `$.users[?twice(@.age) >= 36]`。

方法参数占位符参阅[路径参数](#path-parameters)。

### JSON Pointer {#json-pointer}

[JSON Pointer (RFC 6901)](https://www.rfc-editor.org/rfc/rfc6901.html) 通过斜杠分隔的引用 token 定位**单个位置**，不支持通配符、过滤器或切片。

#### Pointer token 与转义 {#pointer-tokens-and-escaping}

| 语法 | 含义 |
| --- | --- |
| `""` | 根文档（空 Pointer） |
| `/name` | 名为 `name` 的对象成员 |
| `/users/0/name` | 经数组下标 `0` 访问嵌套成员 |
| `/` | 名称为空字符串的成员 |
| `/a~1b` | 名为 `a/b` 的成员 |
| `/m~0n` | 名为 `m~n` 的成员 |
| `/items/-` | 写入时的数组追加位置 |
| `/0` | 对象属性 `"0"` 或数组下标 `0`，取决于父节点类型 |

转义按 token 处理：

| 属性名中的字符 | Pointer 编码 |
| --- | --- |
| `~` | `~0` |
| `/` | `~1` |

例如成员名 `a~/b` 应表示为 `/a~0~1b`，无效的 `~` 转义序列会被拒绝。

```java
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String name = pointer.get(user, String.class);
pointer.put(user, "Alice");

JsonPointer.parse("/items/-").add(user, "new item");
```

当父节点是数组时，规范化的非负整数 token（在 32 位下标范围内，且除 `0` 外不能有前导零）作为数组下标；当父节点是对象时，它仍是属性名。`/01` 这样的 token 是成员名，不是数组下标。

末尾 `-` token 在可写数组中表示追加位置，并不是可读取的数组元素；在对象中它可以表示名为 `"-"` 的成员。非末尾的 `-` 被当作普通成员名。

`JsonPointer.parse("")` 选择根节点；`JsonPointer.parse("/")` 选择空名称成员。与 `JsonPath.parse()` 不同，`JsonPointer.parse()` 不会去掉首尾空白，因为空白可能是 token 的一部分。

RFC 6901 还定义了以 `#` 开头的 URI fragment 表示。但 `JsonPointer.parse()` 只接受普通 Pointer 形式（`""` 或以 `/` 开头的字符串），**不接受 `#...` 形式**。

#### JSONPath 与 Pointer 互操作 {#jsonpath-and-pointer-interoperability}

```java
JsonPath path = JsonPath.parse("/users/0/name");
JsonPointer pointer = JsonPointer.parse("/users/0/name");

String expr = path.toExpr();             // $.users[0].name
String ptr = pointer.toExpr();           // /users/0/name
String converted = JsonPath.parse("$.users[0].name").toPointerExpr();
```

`JsonPath.parse()` 会将斜杠开头的输入识别为 Pointer。`JsonPath.toExpr()` 生成 JSONPath 语法，`JsonPointer.toExpr()` 生成 Pointer 语法。`toPointerExpr()` 仅适用于可表示的单位置路径；通配符、过滤器、联合、切片及后代选择不能表示为 JSON Pointer。注意数字 Pointer Token 可以表示对象属性名或数组下标，而普通 JSONPath 下标选择器定位数组元素；语法转换并不保证在所有模型上语义相同。

## 正则安全 {#regex-safety}

JSONPath 的 `=~`、`match()` 和 `search()` 默认使用 `RegexEngine.DEFAULT`，启用 `RegexGuard.DEFAULT`。安全拒绝抛出 `RegexRejectedException`。对于非法或不支持的正则，`=~` 抛出 `RegexCompileException`，而 `match()` 和 `search()` 返回 `false`。

Runtime 路径的常量正则在解析时编译一次；动态正则在求值时检查并编译。

Runtime Path 可显式指定 Engine：

```java
RegexEngine engine = RegexEngine.JDK_ENGINE; // Unguarded; trusted patterns only
JsonPath path = JsonPath.parse("$.users[?@.name =~ /^A/i]", engine);
```

防护规则及局限性参阅[正则安全](./validating#regex-safety)，RE2/J 示例参阅[自定义正则引擎](./validating#custom-regex-engines)。

## NodeStream {#nodestream}

`NodeStream` 将 OBNT 值上的导航与 Java Stream 风格的处理结合起来。基于路径的操作可以为每个元素读取单个值，也可以展开多个匹配结果。

```java
List<String> names = NodeStream.of(user)
        .findByPath("$.friends[*].name", String.class)
        .filter(name -> name.length() > 3)
        .distinct()
        .toList();
```

| 方法 | 行为 |
| --- | --- |
| `getByPath()` / `asByPath()` | 将每个输入映射到单个路径值 |
| `findByPath()` / `findAsByPath()` | 展开每个输入匹配到的所有节点 |
| `evalByPath()` / `evalAsByPath()` | 求值并展开列表结果 |
| `filter()`、`map()`、`distinct()`、`sorted()` | 标准流式转换 |
| `toList()`、`count()`、`collect()` | 终止操作 |

每个 `NodeStream` 都包装了一个只能使用一次的 Java Stream；终止操作会消费它。`NodeStream.of(list)` 遍历 List 元素，`NodeStream.of((Object) list)` 将整个 List 作为一个根对象。单位置操作为每个输入保留一个结果（缺失路径返回 null）；`findByPath()` 展开匹配结果并保留匹配到的 null。`evalByPath()` 展开 List 结果并跳过 null 求值结果。

## Compiled Navigation {#compiled-navigation}

对于构建时已知的路径，`@CompiledNavigator` 生成专用 Java 实现。直接属性访问和受支持的遍历可以避免重复解释表达式。

针对自己的模型定义接口。这里 `User` 包含 `name`、`List<Friend> friends`、`Settings settings` 和 `Map<String, String> labels`；`Friend` 包含 `name` 与 `age`，`Settings` 包含可写的 `theme`。

```java
@CompiledNavigator
interface UserNavigator {

    @GetByPath("$.name")
    String name(User user);

    @GetByPath("$.friends[{index}].name")
    String friendName(User user, int index);

    @GetByPath("$.labels[{key}]")
    String label(User user, String key);

    @PutByPath("$.friends[{index}].name")
    void renameFriend(User user, int index, String value);

    @FindByPath("$.friends[*].name")
    List<String> friendNames(User user);

    @FindByPath("$.friends[?@.age >= 18].name")
    List<String> adultNames(User user);

    @EnsurePutByPath("$.settings.theme")
    void setTheme(User user, String value);
}
```

创建并复用生成的实现：

```java
UserNavigator nav = CompiledInstances.create(UserNavigator.class);

String name = nav.name(user);
String friend = nav.friendName(user, 0);
List<String> adults = nav.adultNames(user);

nav.renameFriend(user, 0, "Alice");
nav.setTheme(user, "dark");
```

### 支持的操作 {#supported-operations}

| 注解 | 行为 |
| --- | --- |
| `@GetByPath` | 读取单个目标 |
| `@FindByPath` | 多目标查询，返回 `List<T>` |
| `@PutByPath` | 父节点存在时写入 |
| `@PutIfParentPresentByPath` | 父节点缺失时跳过写入 |
| `@EnsurePutByPath` | 创建缺失的中间容器并写入 |
| `@EnsurePutIfAbsentByPath` | 按需创建父节点，仅在目标缺失或为 null 时写入 |

### 路径参数 {#path-parameters}

根对象是方法的第一个参数。单位置读取与写入方法中的路径占位符按名称引用方法参数，例如上例的 `{index}` 与 `{key}`。数组下标使用 int 参数，对象成员使用 String 参数。写入方法的最后一个参数为新值。每个路径占位符必须匹配方法参数，多余的未使用参数会被拒绝。

路径本身在编译期固定。`@FindByPath` 只接受根对象，不支持路径占位符。占位符不是通用 Runtime JSONPath 变量。

### 读取与写入 {#compiled-reads-and-writes}

`@GetByPath` 和写入注解要求非根节点的单位置路径；`@FindByPath` 支持通配符、切片、联合、后代与过滤选择，以及受支持的嵌套组合。生成的 getter 对缺失路径在返回类型为引用类型时返回 null；基本类型不能表示缺失值。

写入方法可以返回 void。带返回值的写入在可取得旧值时返回旧值；追加写入返回 null。`@PutIfParentPresentByPath` 跳过缺失的父节点，`@EnsurePutIfAbsentByPath` 跳过写入时返回已有非 null 值。可能返回 null 的操作应使用引用类型或 void 作为返回类型。Ensure 操作不能创建根对象或扩容固定长度的 Java 数组。共享路径更新规则参阅[修改](#mutating)。

### 编译与回退 {#compilation-and-fallback}

Node Navigation 的 Compiled 执行**不会将整条路径委托给运行时求值器**。支持的属性、下标、通配符、切片、联合与递归后代遍历会生成 Java 代码。

对于 Node Navigation，默认 `fallback = false`。设置 `@CompiledNavigator(fallback = true)` 后，不支持的 `@FindByPath` 过滤谓词可以使用 Runtime 求值，外围遍历仍使用生成代码。这不是整条路径的 Fallback。不支持的路径操作或无效声明仍会在编译期失败。序列化输入的 fallback 使用不同的局部物化机制，参阅 [Streaming Navigation](#streaming-navigation)。

在接口中声明自定义 ValueCodec、ExternalNode 和 RegexEngine 字段。例如，使用 RE2/J 作为路径正则引擎：

```java
@CompiledNavigator
public interface UserNavigator {
    RegexEngine ENGINE = new Re2jRegexEngine();

    @FindByPath("$.users[?@.name =~ /^A/i]")
    List<Object> findUsers(Object root);
}
```

扩展作用域与回退规则参阅 [Compiled APIs](/docs/compiled#extension-scope)，注解处理器配置参阅 [Installation](/docs/installation)。
）会将根节点作为一个匹配结果。Find 返回 `List<T>`；选中的值通过共享的编译期类型绑定能力转换为声明的结果类型。

### 提前终止与完整扫描

默认情况下，`fullScan = false`。当请求的结果已经确定时，Streaming Navigation 会停止读取，而不是消费完整文档。未选中的子树会被跳过，不会被物化。

如果需要消费完整文档，可以设置 `fullScan = true`：

```java
@CompiledNavigator(
    backend = Backend.JACKSON2,
    fullScan = true
)
interface CompleteInputNavigator {
    @GetByPath("$.users[2].name")
    String name(@Input String json);
}
```

完整扫描会消费整个文档并检查文档终止状态。默认提前终止模式不保证未读取的后缀有效。两种模式都可能触发底层读取器预读，因此调用后的输入位置不能作为可靠的续读边界。操作结束后 Parser 会关闭，但传入的 Reader 或 InputStream 仍由调用方负责管理。

### 回退与局部物化

并非所有选择器都能由流式 Parser 直接执行。默认情况下，不支持的选择器会在编译期报错。设置 `fallback = true` 后，编译器可以物化所需子树，再交给现有的 Compiled Node Navigation 实现继续处理：

```java
@CompiledNavigator(
    backend = Backend.JACKSON2,
    fallback = true
)
interface FlexibleInputNavigator {
    @FindByPath("$.users[?@.age >= 18].name")
    List<String> adultNames(@Input String json);
}
```

| 操作 | 需要回退的选择器 |
| --- | --- |
| Get | 负数下标 |
| Find | Descendant、Union、Filter、负数下标，以及非正向 Slice |

回退是局部的：外围流式选择器仍然可以跳过无关输入。如果 Filter 引用了文档根节点，为保留求值上下文，可能需要物化整个根文档。Streaming fallback 使用 Compiled Node Navigation，不会切换到 Runtime 路径解释或 Runtime Filter 求值。动态负数下标参数同样需要开启 fallback；否则传入负数时会在执行期失败。

Streaming Navigation 仅支持读取操作。写入和 Find 动态选择器即使开启 fallback，也会在编译期报错。

Streaming Navigation 的性能测量与对比参阅 [Benchmarks](/docs/benchmarks)。

## 性能 {#performance}

SJF4J 同时提供 Runtime JSONPath 导航与Compiled 实现。性能取决于路径、对象表示和负载；对于静态类型的 POJO 访问，Compiled Navigation 可以显著降低开销。

与 Jayway JsonPath 的测试对比和方法参阅 [Benchmarks](/docs/benchmarks)。

**API 参考（最新发布版本）：** [JsonPath](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/path/JsonPath.html) · [JsonPointer](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/path/JsonPointer.html) · [@CompiledNavigator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/path/CompiledNavigator.html) · [NodeStream](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/node/NodeStream.html)
