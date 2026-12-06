---
title: "对象补丁"
description: "直接对 Java 对象应用基于路径的 JSON Patch、JSON Merge Patch 和按索引深度合并。"
translationSourceSha: "a6573d89ab82290efbb32782185deec1d182d598"
---

# 对象补丁 {#patching}

SJF4J 直接对 Java 对象图应用补丁，无须序列化。根据更新需求选择机制：

| 机制 | 适用场景 | API |
| --- | --- | --- |
| [JSON Patch (RFC 6902)](https://www.rfc-editor.org/rfc/rfc6902) | 按顺序执行精确路径更新和断言 | `JsonPatch` |
| [JSON Merge Patch (RFC 7396)](https://www.rfc-editor.org/rfc/rfc7396) | 对象局部更新与成员删除 | `Patches.mergePatch()` |
| Indexed Merge | 对象和数组的递归更新及默认值填充 | `Patches.indexedMerge()` |

三种机制均适用于受支持的 [OBNT 模型](/docs/modeling)，具体修改能力取决于目标对象。

## JSON Patch (RFC 6902) {#json-patch-rfc-6902}

### 应用补丁 {#applying-a-patch}

JSON Patch 文档是按顺序排列的操作数组。使用 `JsonPatch.fromJson()` 解析文档并应用到目标：

```java
JsonObject user = JsonObject.of("name", "Bob", "age", 20);

JsonPatch patch = JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "/name", "value": "Alice"},
          {"op": "add", "path": "/city", "value": "Paris"},
          {"op": "remove", "path": "/age"}
        ]
        """);

Object result = patch.apply(user);
// {"name":"Alice","city":"Paris"}
```

每个操作都基于前一操作的结果。非根更新修改被寻址的容器；根操作可以替换文档。始终接收返回的根对象。`JsonObject` 和 `JsonArray` 也提供行为相同的 `target.apply(patch)`。

### Pointer 路径 {#pointer-paths}

`path` 与 `from` 均使用 [JSON Pointer (RFC 6901)](https://www.rfc-editor.org/rfc/rfc6901)，而非 JSONPath 表达式。

| Pointer | 位置 |
| --- | --- |
| `""` | 整个文档 |
| `/profile/name` | 嵌套 Object 成员 |
| `/items/0` | 第一个 Array 元素 |
| `/items/-` | Array 追加位置 |
| `/a~1b` | 名称为 `a/b` 的 Object 成员 |
| `/a~0b` | 名称为 `a~b` 的 Object 成员 |
| `/` | 名称为空字符串的 Object 成员 |

Array 索引从零开始，不允许负数或前导零。父容器为 Object 时，数字 Token 与 `-` 均为字面成员名称。标准操作要求中间父容器已存在，不会自动创建缺失容器。Pointer 语法与访问规则参阅 [Navigating](/docs/navigating)。

### 支持的操作 {#operations}

| 操作 | 必需字段 | 非根路径行为 |
| --- | --- | --- |
| `add` | `path`、`value` | 添加或替换 Object 成员；向 Array 插入 |
| `remove` | `path` | 删除已存在的成员或元素 |
| `replace` | `path`、`value` | 替换已存在的成员或元素 |
| `move` | `path`、`from` | 删除源位置，并将值添加到目标位置 |
| `copy` | `path`、`from` | 深复制源值并添加到目标位置 |
| `test` | `path`、`value` | 断言位置存在且结构相等 |

每个操作还必须包含 `op` 名称。需要 `value` 时应显式提供，包括 JSON null。SJF4J 扩展操作 `exist` 与 `ensurePut` 在下文介绍。

#### 添加、替换与删除 {#add-replace-and-remove}

Object 的 `add` 可以新增或覆盖成员。Array 的 `add` 插入新元素并移动后续元素；只更新元素而不改变长度时使用 `replace`。

```java
JsonArray items = JsonArray.of("a", "b", "c");

JsonPatch.fromJson("""
        [
          {"op": "add", "path": "/1", "value": "x"},
          {"op": "replace", "path": "/2", "value": "y"},
          {"op": "remove", "path": "/0"},
          {"op": "add", "path": "/-", "value": "z"}
        ]
        """)
        .apply(items);
// ["x","y","c","z"]
```

Array 插入允许从零到当前长度的索引，或追加 Token `-`。替换和删除必须指向已存在索引。缺失成员、越界索引以及不受支持的修改都会失败。对于固定长度 Java 数组，只能使用范围内替换。

#### 移动与复制 {#move-and-copy}

```java
JsonObject source = JsonObject.of(
        "profile", JsonObject.of("name", "Alice"));

JsonPatch.fromJson("""
        [
          {"op": "copy", "from": "/profile", "path": "/backup"},
          {"op": "move", "from": "/profile", "path": "/current"}
        ]
        """)
        .apply(source);

source.getJsonObject("current").put("name", "Bob");
// backup.name is still "Alice"
```

`copy` 对受支持结构使用深复制语义。`move` 移动原始值，不进行深复制。不能将值移动到自身后代路径；源与目标 Pointer 相同时不执行修改。同一 Array 内的移动在删除源元素后确定目标索引。

```java
JsonArray items = JsonArray.of("a", "b", "c");
JsonPatch.fromJson(
        "[{\"op\":\"move\",\"from\":\"/0\",\"path\":\"/2\"}]")
        .apply(items);
// ["b","c","a"]
```

#### 断言与显式 null {#test-and-explicit-null}

`test` 是只读操作，使用 JSON 结构相等语义，而不是 Java 引用同一性。Object 成员顺序无关，Array 元素顺序有意义。`1` 与 `1L` 等数值相等的值会判定为相等。存在的 null 成员与缺失成员并不等价。

```java
JsonObject state = JsonObject.of("version", 1, "note", null);

JsonPatch.fromJson("""
        [
          {"op": "test", "path": "/version", "value": 1},
          {"op": "test", "path": "/note", "value": null},
          {"op": "replace", "path": "/version", "value": 2}
        ]
        """)
        .apply(state);

// Fails: /missing does not exist, even though the expected value is null.
JsonPatch.fromJson("""
        [
          {"op": "test", "path": "/missing", "value": null}
        ]
        """)
        .apply(state);
```

可在依赖该条件的写入之前使用 `test` 作为前置条件。断言失败会停止补丁，但不会提供同步或事务隔离。

### SJF4J 扩展 {#sjf4j-extensions}

使用 `exist` 断言位置存在而不检查值，使用 `ensurePut` 创建缺失或为 null 的中间容器并写入最终值。这两个操作名称不属于 RFC 6902。

```java
JsonObject settings = JsonObject.of("enabled", null);

JsonPatch.fromJson("""
        [
          {"op": "exist", "path": "/enabled"},
          {"op": "ensurePut", "path": "/server/host", "value": "localhost"}
        ]
        """)
        .apply(settings);
// {"enabled":null,"server":{"host":"localhost"}}
```

`ensurePut` 使用 put 语义：更新已有 Array 元素或在末尾追加，而非插入。它不会创建稀疏数组、覆盖不兼容的非 null 中间值，也不会绕过 POJO 构造与写入限制。根必须是合适的非 null 容器；如需替换整个文档，使用根路径的 `add` 或 `replace`。需要跨库兼容的 JSON Patch 文档时，仅使用六种标准操作。

### 根操作 {#root-operations}

空 Pointer `""` 指向根。必须接收返回值，因为 Java 无法通过修改旧对象来替换调用方变量。

```java
Object root = JsonObject.of("old", true);

root = JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "", "value": {"name": "Alice"}},
          {"op": "add", "path": "/age", "value": 18}
        ]
        """)
        .apply(root);
// {"name":"Alice","age":18}

root = JsonPatch.fromJson("[{\"op\":\"remove\",\"path\":\"\"}]")
        .apply(root);
// null
```

| 根操作 | 结果 |
| --- | --- |
| `add` / `replace` | 返回指定值，包括 null |
| `remove` | 返回 Java null |
| `copy` | 返回选中源值的深复制 |
| `move` | 返回选中源值，需要时从旧根中删除该值 |
| `test` | 比较整个根，包括 null |
| `exist` | 根路径始终存在，即使根为 null |

null 根不能作为非根操作的目标。同一补丁中的后续操作使用新的根。

### 构造补丁 {#constructing-a-patch}

如果在 Java 中构建补丁，而不是从 JSON 解析，可以使用 `PatchOperation`。构造器参数依次为操作名称、目标 Pointer、值及源 Pointer。

```java
JsonPatch patch = new JsonPatch();
patch.add(new PatchOperation(PatchOperation.STD_ADD,
        JsonPointer.parse("/name"), "Alice", null));
patch.add(new PatchOperation(PatchOperation.STD_COPY,
        JsonPointer.parse("/alias"), null, JsonPointer.parse("/name")));

JsonObject target = new JsonObject();
Object result = patch.apply(target);

String json = patch.toJson();
JsonPatch restored = JsonPatch.fromJson(json);
```

也可以直接执行单个操作。`getOp()`、`getPath()`、`getValue()` 和 `getFrom()` 提供操作字段。

```java
PatchOperation change = new PatchOperation(
        PatchOperation.STD_REPLACE,
        JsonPointer.parse("/name"), "Bob", null);

Object result = change.apply(target);
```

未使用的构造器参数传入 null。`new JsonPatch(List<PatchOperation>)` 以传入 List 为底层列表，对该 List 的修改仍会反映到补丁中。操作值按引用保留。

### 生成补丁 {#generating-a-patch}

`JsonPatch.diff(source, target)` 创建将一个结构转换为另一个结构的补丁，不主动修改任一输入。

```java
List<Integer> source = Arrays.asList(1, 2, 3);
List<Integer> target = Arrays.asList(1, 5, 3, 4);

JsonPatch patch = JsonPatch.diff(source, target);
Object result = patch.apply(new ArrayList<>(source));
// [1, 5, 3, 4]
```

此例生成的操作如下（省略未使用字段）：

```json
[
  {"op":"replace","path":"/1","value":5},
  {"op":"add","path":"/-","value":4}
]
```

Object 按成员名称比较，Array 按索引比较。Array 增长时生成追加操作，缩短时从末尾生成删除操作。Diff 不保证最少编辑操作，也不会推断移动或元素标识。支持根与 null 之间的转换。仅需要操作列表时使用 `Patches.diff(source, target)`。Payload 可能与目标对象图共享引用；应用补丁时，目标模型必须支持生成的全部修改。

## JSON Merge Patch (RFC 7396) {#json-merge-patch-rfc-7386}

### 对象局部更新 {#partial-object-updates}

Merge Patch 使用补丁文档自身的结构，而不是路径。适用于更新指定 Object 成员，同时保留其他成员。

```java
JsonObject user = JsonObject.of(
        "name", "Bob",
        "profile", JsonObject.of("city", "Paris", "age", 18),
        "tags", JsonArray.of("a", "b"));

JsonObject changes = JsonObject.of(
        "name", null,
        "profile", JsonObject.of("age", 20),
        "tags", JsonArray.of("x"));

Object result = Patches.mergePatch(user, changes);
```

结果：

```json
{
  "profile": {"city": "Paris", "age": 20},
  "tags": ["x"]
}
```

| 补丁成员 | 行为 |
| --- | --- |
| 缺失 | 保持目标成员不变 |
| Object | 递归合并，必要时创建 Object |
| Array | 替换整个成员值 |
| 标量 | 赋予指定值 |
| Null | 如果成员存在则删除 |

null 补丁成员无法表达显式 null 赋值。此时应使用 JSON Patch 的 `replace` / `add` 或 Indexed Merge。删除缺失成员不执行修改。POJO 声明属性不支持删除，会直接失败而不是赋值 null。

### 根与形态变化 {#root-and-shape-changes}

非 Object 补丁直接替换根。如果补丁为 Object、目标不是 Object，则以新的空 `JsonObject` 开始合并。Object 补丁应用于已有 Object 时会原地修改。

```java
Object root = Patches.mergePatch(42, JsonObject.of("name", "Alice"));
// {"name":"Alice"}

root = Patches.mergePatch(root, JsonArray.of(1, 2));
// [1,2]

root = Patches.mergePatch(root, null);
// null
```

替换值（包括 Array）按引用赋值，而不是复制。即使大多数更新保留根，也应始终使用返回值。

## Indexed Merge {#indexed-merge}

### 合并对象与数组 {#merging-objects-and-arrays}

Indexed Merge 是 SJF4J 扩展。Object 按成员名称合并，Array 按索引合并。形态相同的容器递归合并，否则根据覆盖策略赋值。

```java
JsonObject state = JsonObject.of(
        "items", JsonArray.of(10, 20, 30, 40),
        "config", JsonObject.of("a", 1));

JsonObject changes = JsonObject.of(
        "items", JsonArray.of(null, 25, null),
        "config", JsonObject.of("b", 2));

Patches.indexedMerge(state, changes, true, false);
```

结果：

```json
{
  "items": [10, 25],
  "config": {"a": 1, "b": 2}
}
```

方法返回 void，不能替换根。根或补丁为 null，或根不是匹配的 Object/Object 或 Array/Array 形态时，不执行更新。SJF4J 容器也提供等价的 `state.indexedMerge(changes, true, false)`。

### 覆盖与默认值 {#overwrite-and-defaults}

| 参数 | 行为 |
| --- | --- |
| `overwrite = true` | 使用补丁值覆盖已有值 |
| `overwrite = false` | 填充缺失或 null 值，保留已有非 null 值 |
| `deepCopy = true` | 深复制被赋值的复合结构 |
| `deepCopy = false` | 被赋值的复合结构按引用共享 |

两个标志均为显式参数，不存在隐式默认值。相同形态的容器在两种覆盖设置下均递归合并，因此 `false` 可以填充嵌套默认值，而不替换已有对象。

```java
JsonObject config = JsonObject.of(
        "port", 8080,
        "host", null,
        "tls", JsonObject.of("enabled", true));

JsonObject defaults = JsonObject.of(
        "port", 80,
        "host", "localhost",
        "tls", JsonObject.of("enabled", false, "verify", true));

Patches.indexedMerge(config, defaults, false, true);
// {"port":8080,"host":"localhost","tls":{"enabled":true,"verify":true}}
```

子节点形态不同时，赋值遵循 `overwrite`。Object null 是普通赋值：启用覆盖后可将成员值清空为 null，而不删除成员。

### Array 更新与截断 {#array-updates-and-truncation}

与 Merge Patch 不同，Indexed Merge 更新已有索引，也可连续追加新元素。空补丁 Array 不执行修改。null 元素仅在 Array 合并时具有特殊语义：非末尾 null 跳过索引，最后一个 null 将目标截断到此前长度。

对于原始 Array `[10, 20, 30, 40]` 和 `overwrite = true`：

| 补丁 | 结果 | 含义 |
| --- | --- | --- |
| `[1]` | `[1,20,30,40]` | 替换索引 0，保留尾部 |
| `[null,25,35]` | `[10,25,35,40]` | 跳过索引 0 |
| `[null,25,null]` | `[10,25]` | 跳过、更新、截断 |
| `[null]` | `[]` | 清空 |
| `[]` | `[10,20,30,40]` | 不修改 |
| `[1,2,3,4,5]` | `[1,2,3,4,5]` | 替换并追加 |

截断独立于 overwrite 标志。不要用末尾 null 表达跳过最后一个索引。Indexed Merge 不会创建稀疏数组，Java 数组不能增长或缩短。

```java
JsonArray items = JsonArray.of(10, 20, 30);
Patches.indexedMerge(items, JsonArray.of(99, null), false, false);
// [10]
```

当补丁 Array 被赋给非 Array 位置，而不是合并到已有 Array 时，末尾 null 标记会在赋值前移除；被赋值 Array 中其他 null 元素保持原样。

```java
JsonObject config = JsonObject.of("items", "old");
JsonObject changes = JsonObject.of("items", JsonArray.of(1, null, 3, null));

Patches.indexedMerge(config, changes, true, false);
// {"items":[1,null,3]}
```

## Java 模型补丁 {#patching-java-models}

补丁使用 JSON 属性名称，包括 `@NodeProperty` 名称与配置的命名策略。具体写入能力由目标实际 Java 表示决定。

```java
public class User {
    @NodeProperty("display_name")
    public String name;
    public int age;
    public List<String> tags = new ArrayList<>();
}

User user = new User();
user.name = "Bob";

JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "/display_name", "value": "Alice"},
          {"op": "add", "path": "/tags/-", "value": "admin"}
        ]
        """)
        .apply(user);

Patches.mergePatch(user, JsonObject.of("age", 30));
```

| 表示 | 修改规则 |
| --- | --- |
| 可变 Map / JsonObject | 添加、替换与删除成员 |
| 普通 POJO | 写入可设置的声明属性；不能任意新增或删除属性 |
| JOJO | 写入可设置的声明属性，增删动态成员；声明成员不可删除 |
| 可变 List / JsonArray | 根据实际支持能力替换、插入、追加和删除元素 |
| Java 数组 | 仅替换已有元素 |
| Set | 不应依赖基于位置的插入、替换或删除 |
| Record / 不可变容器 | 不能假设成员可写；可变后代仍可能允许更新 |

补丁写入是结构节点操作，而非通用映射或绑定 API。应提供与目标 Java 属性类型兼容的值。需要转换或构造其他 Java 模型时，使用 [Mapping](/docs/mapping)。

Runtime Patching 可穿透 [Optional](/docs/modeling#optional) 访问内部 Object 或 Array，并按其实际 Java 修改能力更新内容。JSON Patch 的 `test` 使用 JSON 语义（empty Optional 等价于 null）；`copy` 保留源包装及其嵌套层级。替换整个已声明的 Optional 属性时，仍须遵循目标 Java 类型约束；删除声明属性也仍然不受支持。

## 修改与复制 {#mutation-and-copying}

### 引用共享 {#reference-sharing}

补丁尽可能修改传入的目标。新的复合值通常按引用赋值；补丁文档与更新后的对象可能共享可变子节点。

```java
JsonObject payload = JsonObject.of("name", "Alice");
JsonPatch patch = new JsonPatch();
patch.add(new PatchOperation(PatchOperation.STD_ADD,
        JsonPointer.parse("/profile"), payload, null));

JsonObject user = new JsonObject();
patch.apply(user);

user.getJsonObject("profile").put("name", "Bob");
// payload.name is also "Bob"
```

| 操作 | 复制行为 |
| --- | --- |
| JSON Patch `add` / `replace` / `ensurePut` | 共享传入的 Payload |
| JSON Patch `copy` | 深复制受支持的源结构 |
| JSON Patch `move` | 转移源值 |
| `diff()` | 保留来自目标的 Payload 引用 |
| Merge Patch | 共享替换值 |
| Indexed Merge | `deepCopy = true` 时复制被赋值的复合值 |

将补丁复用于多个目标时，不要假设其 Payload 独立于此前的结果。应按需要深复制 Payload 或补丁。Indexed Merge 的 `deepCopy` 不会克隆已有目标对象图。

### 错误与隔离更新 {#errors-and-isolated-updates}

JSON Patch 操作失败会抛出 `NodeException` 并停止执行。JSON Patch Handler 错误包含操作及 Pointer，并保留原始异常作为 Cause。解析失败属于绑定错误。**补丁不具备事务性**：后续操作失败时，此前的修改可能保留，Merge 也一样。Merge 操作也可能直接传播底层 Java 容器的修改异常。移动操作在目标插入失败时尝试恢复源位置，但这并不是通用回滚保证。

```java
JsonObject original = JsonObject.of("name", "Alice", "version", 1);
JsonPatch patch = JsonPatch.fromJson("""
        [
          {"op": "replace", "path": "/name", "value": "Bob"},
          {"op": "test", "path": "/version", "value": 2}
        ]
        """);

try {
    patch.apply(original);
} catch (NodeException e) {
    System.out.println(e.getMessage());
}
// original.name is now "Bob"
```

如果失败时需要保留原对象图，应将补丁应用到独立副本，仅在成功后发布结果根。例如使用独立的 JSON 风格工作副本和新解析的补丁文档：

```java
JsonObject current = JsonObject.of("name", "Alice");
String patchJson = """
        [
          {"op": "replace", "path": "/name", "value": "Bob"}
        ]
        """;

Object working = Sjf4j.global().deepCopy(current);
Object updated = JsonPatch.fromJson(patchJson).apply(working);
// Publish updated only after apply() succeeds.
```

基于副本的更新可以保护受支持的原始结构，但不能消除 Getter 或自定义 Handler 的外部副作用。应用级原子性仍需单独协调发布及并发访问。

## 自定义补丁操作 {#advanced-usage}

使用 `OperationRegistry.register(name, handler)` 扩展 JSON Patch，提供应用特定操作。`OperationHandler` 接收目标根及 `PatchOperation`，返回 void。例如定义向已有字符串成员追加文本的操作：

```java
OperationRegistry.register("appAppendText", (target, operation) -> {
    JsonPointer path = operation.getPath();
    if (path.length() == 1 || !path.contains(target)) {
        throw new NodeException("Expected an existing non-root path");
    }

    Object current = path.getNode(target);
    Object suffix = operation.getValue();
    if (!(current instanceof String) || !(suffix instanceof String)) {
        throw new NodeException("Expected string values");
    }

    path.replace(target, (String) current + (String) suffix);
});

JsonObject state = JsonObject.of("name", "Alice");
JsonPatch.fromJson("""
        [
          {"op": "appAppendText", "path": "/name", "value": " Smith"}
        ]
        """)
        .apply(state);
// {"name":"Alice Smith"}
```

自定义操作应在应用启动时注册。注册是全局性的，会替换同名 Handler；应使用独立应用名称，不要覆盖标准操作。使用 `OperationRegistry.exists(name)` 或 `get(name)` 检查 Registry。未知操作在应用时失败。自定义 Handler 可修改传入根，但不能返回替换根，必须显式处理或拒绝根路径。标准根操作由 SJF4J 自身处理。自定义操作与普通 RFC 6902 实现不具备互操作性。

**API 参考（最新发布版本）：** [JsonPatch](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/JsonPatch.html) · [Patches](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/Patches.html) · [PatchOperation](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/PatchOperation.html) · [OperationRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/OperationRegistry.html)
