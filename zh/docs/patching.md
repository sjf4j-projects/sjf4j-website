---
title: "对象补丁"
description: "直接对 Java 对象图应用和生成 JSON Patch、JSON Merge Patch 与按索引深度合并。"
translationSourceSha: "7b1bce5bc599f7466cef6438e9251ccad72c4316"
---

# 对象补丁 {#patching}

SJF4J 直接对受支持的 Java 对象图执行结构更新，无须先序列化为中间 JSON 树。根据更新语义选择：

| 机制 | 标准 | 语义 | API |
| --- | --- | --- | --- |
| [JSON Patch](https://www.rfc-editor.org/rfc/rfc6902) | RFC 6902 | 使用 JSON Pointer 定位的有序操作 | `JsonPatch` |
| [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) | RFC 7396 | 递归更新对象；`null` 删除成员 | `Patches.merge()` |
| Indexed Merge | SJF4J 扩展 | 对象按键、数组按索引递归合并 | `Patches.mergeIndexed()` |

三种机制均可操作受支持的 [OBNT 模型](/docs/modeling)，具体修改能力取决于目标的 Java 表示。

## JSON Patch (RFC 6902) {#json-patch-rfc-6902}

JSON Patch 将更新表示为有序操作数组。每个操作通过 [JSON Pointer](/docs/navigating#json-pointer) 定位目标；后续操作会看到前序操作产生的修改。

### 应用补丁 {#applying-a-patch}

```java
JsonObject user = JsonObject.of(
        "name", "Bob",
        "age", 20);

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

操作按文档顺序执行。非根操作会修改目标容器；根操作可以替换或删除文档，因此必须使用返回值。删除根节点返回 Java `null`。`JsonObject` 和 `JsonArray` 也提供 `apply(patch)` 便捷方法。如果根是字面量 Java `null`，请调用 `patch.apply((Object) null)` 选择根操作重载。

### 操作 {#operations}

| 操作 | 必需字段 | 行为 |
| --- | --- | --- |
| `add` | `path`、`value` | 添加或替换 Object 成员；向 Array 插入元素 |
| `remove` | `path` | 删除已有成员或数组元素 |
| `replace` | `path`、`value` | 替换已有成员或数组元素 |
| `move` | `from`、`path` | 删除源位置并添加到目标位置 |
| `copy` | `from`、`path` | 深复制源值到目标位置 |
| `test` | `path`、`value` | 断言目标存在且值相等 |
| `exist` | `path` | 断言路径存在，包括值为 null 的情况 |
| `ensurePut` | `path`、`value` | 创建缺失的中间容器并写入值 |

前六种操作由 RFC 6902 定义。`exist` 和 `ensurePut` 是 SJF4J 扩展；需要跨实现互操作时，只使用六种标准操作。Array 的 `add` 会插入元素并移动后续元素；`replace` 只更新已有索引。`add` 支持追加 Token `-`。`copy` 深复制受支持结构，`move` 转移原始值。不能将值移动到自身后代路径；同一数组内移动时，会在删除源元素后计算目标索引。

### Pointer 路径 {#pointer-paths}

`path` 和 `from` 均使用 JSON Pointer (RFC 6901)，而不是 JSONPath。

| Pointer | 位置 |
| --- | --- |
| `""` | 整个文档 |
| `/profile/name` | 嵌套 Object 成员 |
| `/items/0` | 第一个 Array 元素 |
| `/items/-` | Array 追加位置 |
| `/a~1b` | 名称为 `a/b` 的成员 |
| `/a~0b` | 名称为 `a~b` 的成员 |
| `/` | 名称为空字符串的成员 |

Array 索引从零开始，不允许负数或前导零。父容器为 Object 时，数字 Token 是字面成员名称。完整语法参阅 [Navigating](/docs/navigating)。

### SJF4J 扩展 {#sjf4j-extensions}

`exist` 检查路径是否存在，不比较值；值为 null 的已有成员也满足断言。`ensurePut` 会在写入最终值前创建缺失或为 null 的中间容器：

```java
JsonObject settings = JsonObject.of("enabled", null);

JsonPatch.fromJson("""
        [
          {"op": "exist", "path": "/enabled"},
          {"op": "ensurePut", "path": "/server/host", "value": "localhost"}
        ]
        """).apply(settings);

// {"enabled":null,"server":{"host":"localhost"}}
```

在数组位置，`ensurePut` 更新已有元素或在末尾追加，不会插入并移动后续元素。它不会创建稀疏数组，也不会覆盖不兼容的非 null 中间值。非根写入要求根是合适的容器。

### 校验 {#validation}

`JsonPatch.fromJson()` 返回前会解析并校验文档，拒绝未知操作、缺少必需字段、无效 Pointer 和不合法的操作结构。必需的 `value` 可以显式指定 JSON null；省略字段则不同。

通过其他方式创建或绑定补丁时，显式调用 `validate()`：

```java
JsonPatch patch = runtime.fromJson(json, JsonPatch.class);
patch.validate();
```

校验只检查操作结构，不检查目标；它不能保证路径存在、目标可变或 Payload 与 Java 属性兼容，这些条件会在执行时检查。

### Copy Apply {#copy-apply}

需要隔离原始目标和补丁 Payload 时，使用 `copyApply()`：

```java
Object updated = patch.copyApply(user);

// user is unchanged
```

`copyApply()` 深复制目标，并在执行前分别复制每个操作所需的值，返回最终根对象（包括根替换或删除）。不可变值可以共享；复制不保留对象图身份关系，每个操作获得独立的 Payload 副本。自定义 Handler 和 Codec 仍需遵守各自的复制契约。普通 `apply()` 会尽可能原地修改目标；`add`、`replace` 和 `ensurePut` 的值按引用保留。

## 生成补丁 {#generating-a-patch}

`Patches.diff(source, target)` 生成将源对象图转换为目标对象图的 `JsonPatch`。数组比较默认使用 `INDEXED`；需要对齐相等元素时，可显式选择 `MYERS`。

```java
List<Integer> source = Arrays.asList(1, 2, 3);
List<Integer> target = Arrays.asList(1, 5, 3, 4);

// Default: indexed array comparison
JsonPatch indexed = Patches.diff(source, target);

// Explicit: bounded Myers array comparison
JsonPatch myers = Patches.diff(source, target, DiffStrategy.MYERS);

Object result = myers.apply(new ArrayList<>(source));
// [1, 5, 3, 4]
```

`DiffStrategy.INDEXED` 按索引比较数组元素，再追加或删除尾部。`DiffStrategy.MYERS` 对齐语义相等的元素，并递归比较未匹配区间中的配对元素，再生成插入和删除操作。

Myers 使用有界搜索。单个数组比较超过 65,536 个总元素、编辑距离 64 或 262,144 次相等性比较时，回退到 Indexed。Myers 不推断 `move` / `copy`，也不保证全局最小补丁。

Diff 使用 OBNT 相等性，包括数值等价、Optional 和属性级 Codec。它不会主动写入输入对象图，但操作 Payload 引用目标图中的物理值；生成的补丁不是独立快照。需要隔离这些 Payload 时使用 `copyApply()`。

长度不同的 Java 数组会整体替换。Set 按遍历顺序比较，但整体替换，不按索引寻址。应用生成的补丁时，目标仍须支持生成的修改并接受替换值。

## JSON Merge Patch (RFC 7396) {#json-merge-patch-rfc-7386}

JSON Merge Patch 使用补丁文档的对象结构描述更新，而不是显式路径。使用 `Patches.merge()` 执行对象局部更新：

```java
JsonObject user = JsonObject.of(
        "name", "Bob",
        "profile", JsonObject.of("city", "Paris", "age", 18),
        "tags", JsonArray.of("a", "b"));

JsonObject changes = JsonObject.of(
        "name", null,
        "profile", JsonObject.of("age", 20),
        "tags", JsonArray.of("x"));

Object result = Patches.merge(user, changes);
```

结果：

```json
{
  "profile": {"city": "Paris", "age": 20},
  "tags": ["x"]
}
```

| 补丁值 | 行为 |
| --- | --- |
| 成员缺失 | 保持目标成员不变 |
| Object | 递归合并；必要时创建 Object |
| Array | 替换整个成员值 |
| 标量 | 赋予指定值 |
| Null | 如果成员存在则删除 |

null 补丁成员表示删除，不是显式赋值 null。需要赋值 null 时，使用 JSON Patch 的 `add` / `replace` 或 Indexed Merge。

非 Object 补丁会直接替换根并返回该值。Object 补丁应用于非 Object 目标时，从新的 `JsonObject` 开始合并；目标本身是 Object 时会原地更新。始终使用返回值。

删除要求对象容器支持移除成员，例如 `JsonObject`、`Map` 或受支持的可变后端树。POJO 声明属性不能删除；尝试删除已有属性会失败，而不是设为 null。替换值按引用赋值，不会复制。

## Indexed Merge {#indexed-merge}

Indexed Merge 是 SJF4J 扩展：Object 按成员名称合并，Array 按索引合并。与 RFC 7396 不同，它可以更新指定数组位置，而不必替换整个数组。

```java
JsonObject state = JsonObject.of(
        "items", JsonArray.of(10, 20, 30, 40),
        "config", JsonObject.of("a", 1));

JsonObject changes = JsonObject.of(
        "items", JsonArray.of(null, 25, null),
        "config", JsonObject.of("b", 2));

Patches.mergeIndexed(state, changes, true, false);

// {
//   "items": [10, 25],
//   "config": {"a": 1, "b": 2}
// }
```

该方法原地修改目标，返回 `void`，不会替换根。根或补丁为 null、根为标量或根容器形态不匹配时，不执行更新。`JsonObject` 和 `JsonArray` 也提供 `mergeIndexed(patch, overwrite, deepCopy)`。

### 覆盖与复制

| 参数 | 行为 |
| --- | --- |
| `overwrite = true` | 使用补丁值覆盖已有值 |
| `overwrite = false` | 填充缺失或 null 值，保留已有非 null 值 |
| `deepCopy = true` | 深复制新赋值的复合值 |
| `deepCopy = false` | 新赋值的复合值按引用共享 |

相同形态的 Object 和 Array 在两种覆盖策略下都会递归合并。因此，`overwrite = false` 可以填充嵌套默认值而不替换已有对象。即使 `deepCopy = true`，已有同形态容器仍原地合并；该标志只作用于新赋值的复合值，不复制已有目标图。Object 中的 null 是普通赋值，不会删除成员。

### Array 更新与截断

Array-to-Array 合并中的 null 具有位置语义：

- 非末尾 null 跳过对应索引。
- 末尾 null 将目标截断到此前长度。
- 截断不受 `overwrite` 影响。
- 空补丁 Array 不执行修改。
- 可以连续追加新索引，但跳过的索引不会创建空洞。

对于初始数组 `[10, 20, 30, 40]` 且 `overwrite = true`：

| 补丁 | 结果 | 含义 |
| --- | --- | --- |
| `[1]` | `[1,20,30,40]` | 替换索引 0，保留尾部 |
| `[null,25,35]` | `[10,25,35,40]` | 跳过索引 0 |
| `[null,25,null]` | `[10,25]` | 跳过、更新、截断 |
| `[null]` | `[]` | 清空数组 |
| `[]` | `[10,20,30,40]` | 不修改 |
| `[1,2,3,4,5]` | `[1,2,3,4,5]` | 替换并追加 |

不要用末尾 null 表示跳过最后一个索引。数组补丁被赋值到非数组位置时，末尾 null 截断标记会在赋值前移除，其他 null 保留。Java `Set` 不能用于位置数组合并；固定长度 Java 数组不能截断。

## Java 模型补丁 {#patching-java-models}

补丁路径使用 JSON 属性名称，包括 `@NodeProperty` 名称和配置的命名策略。具体写入能力由目标 Java 表示决定。

| 表示 | 修改规则 |
| --- | --- |
| 可变 `Map` / `JsonObject` | 添加、替换和删除成员 |
| 普通 POJO | 写入可设置的声明属性；不能任意新增或删除属性 |
| JOJO | 写入声明属性并增删动态成员；声明成员不可删除 |
| 可变 `List` / `JsonArray` | 根据容器能力替换、插入、追加和删除元素 |
| Java 数组 | 仅替换已有元素，不能调整长度 |
| `Set` | 不支持基于位置的插入、替换或删除 |
| Record / 不可变容器 | 不应假设成员可写；仍可能更新其中的可变后代 |

补丁写入是结构节点操作，而不是通用转换 API。需要转换或构造其他 Java 模型时，请使用 [Object Mapping](/docs/mapping)。Optional 包装会被透明遍历；`test` 使用 JSON 相等性，`copy` 保留受支持的包装结构。

## 修改与失败语义 {#mutation-and-copying}

补丁操作不是事务。某个操作在此前操作已修改目标后失败，之前的修改仍会保留；Merge Patch 和 Indexed Merge 也遵循相同的部分更新规则。

| 操作 | 值的所有权 |
| --- | --- |
| JSON Patch `add` / `replace` / `ensurePut` | 按引用保留传入 Payload |
| JSON Patch `copy` | 深复制选中的源值 |
| JSON Patch `move` | 转移原始源值 |
| `Patches.diff()` | 保留来自目标对象图的 Payload 引用 |
| `Patches.merge()` | 替换值按引用赋值 |
| `Patches.mergeIndexed()` | 仅在 `deepCopy = true` 时复制新赋值的复合值 |

如果失败时也必须保持原始受支持目标和内置操作 Payload 不变，请使用 `copyApply()`。隔离能力遵循 SJF4J 深复制语义；不受支持的值、自定义 Handler 和 Codec 仍需满足各自契约。

## 自定义补丁操作 {#advanced-usage}

使用 `OperationRegistry.register()` 注册应用特定操作。Handler 接收当前根对象和 `PatchOperation`，并返回执行后的根对象；它可以修改现有根，也可以返回替换后的根。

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
    return target;
});
```

自定义操作应在应用启动时注册。注册是全局且仅允许插入：已有名称不能再次注册，包括标准操作名称。请使用独立的应用级名称。自定义 Handler 可以实现 `validate(PatchOperation)` 执行与目标无关的结构校验；校验应可重复且无副作用。

**API 参考（最新发布版本）：** [JsonPatch](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/JsonPatch.html) · [Patches](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/Patches.html) · [PatchOperation](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/PatchOperation.html) · [DiffStrategy](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/DiffStrategy.html) · [OperationRegistry](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/patch/OperationRegistry.html)

## 性能

以下结果来自确定性 Fabien Users 测试数据，规模为 100 KB。Full 测试使用 Temurin JDK 25.0.5.1、三个独立 Fork，并以 Best 2 Mean 计算延迟。JSON 解析、测试数据构造和补丁序列化不在计时范围内。延迟和分配量越低越好；分配量使用 JMH GC 的 `B/op` 指标。

### Apply — 100 KB，原地往返

一次调用会应用 11 个操作的正向补丁及其逆向补丁，总计 21 个操作。这是完整往返测量，不是单个操作的耗时。

| 实现 | 输入 | 延迟 (ns/op) | 分配 (B/op) | 加速比 |
| --- | --- | ---: | ---: | ---: |
| zjsonpatch | Jackson2 JsonNode | 30,839.6 | 70,296.2 | 1.000× |
| SJF4J | Jackson2 JsonNode | 3,882.3 | 1,512.0 | **7.944×** |
| SJF4J | Map/List | 2,209.9 | 1,536.0 | — |

加速比仅用于输入表示一致的 Jackson2 JsonNode 对比。zjsonpatch 没有 Map/List API，因此 Map/List 结果只展示原始数据，不计算跨表示加速比。

### Diff — 100 KB

Diff 只测量补丁生成。各实现使用不同的输入表示和数组算法，因此只报告同一库、同一数据表示下不同变体之间的加速比。

| 实现 | 输入 | 延迟 (ns/op) | 分配 (B/op) | 操作数 | 补丁大小 (UTF-8 字节) | 同模型加速比 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| zjsonpatch Default | Jackson2 JsonNode | 561,546.1 | 821,388.0 | 123 | 10,393 | 1.000× |
| zjsonpatch No Move/Copy | Jackson2 JsonNode | 354,396.6 | 315,962.5 | 133 | 13,187 | 1.585× |
| SJF4J Indexed | Map/List | 273,457.9 | 699,569.9 | 4,417 | 373,352 | 1.000× |
| SJF4J Myers | Map/List | 111,089.9 | 105,856.8 | 133 | 12,779 | **2.462×** |

在这组 Map/List 测试中，SJF4J Myers 相比 SJF4J Indexed 快 2.462 倍，生成的操作数从 4,417 降至 133。zjsonpatch 使用 Jackson2 JsonNode，表中数据仅供参考；不能据此宣称 SJF4J Map/List 对 zjsonpatch JsonNode 的跨库 Diff 加速比。

这些结果仅代表特定工作负载，不构成普遍性能保证。测试方法和复现命令参阅 [Patch 基准摘要](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/patch-benchmark.md)；所有测试规模（10/100 KB）、Copy Apply 和原始测量细节参阅[完整报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/patch/2026-12-14-fabien-users-full.md)。
