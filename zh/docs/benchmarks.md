---
title: "性能基准"
description: "SJF4J 在数据绑定、导航、Schema 校验、对象映射、JDBC 映射、JSON Patch 和 GraalVM Native Image 下的性能测量。"
translationSourceSha: "38c44f73dd48a2679bbb57d9e8ba55686b8d14ab"
---

# 性能基准 {#benchmarks}

<p class="benchmark-lead">
  运行时灵活，编译期高效——以实测数据为依据。
  本页展示有代表性的 JMH 对比；完整报告提供工作负载定义、绝对延迟、内存分配、源码和原始结果。
</p>

## 性能概览 {#performance-at-a-glance}

<BenchmarkHighlights />

## JVM 数据绑定 {#data-binding-on-the-jvm}

在 JVM 上，`@CompiledBinder` 会在编译期针对选定的 JSON 或 YAML 后端生成专用代码。以下图表比较 **100KB POJO 读取**，包括两种模型：**Users**（普通标量字段和嵌套对象）与 **Clients**（包含 UUID、日期时间、十进制数和枚举等类型化值）。

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Users POJO 读取 · 原生后端 / CompiledBinder · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 1.24 },
    { label: 'Jackson 3', speedup: 1.26 },
    { label: 'Fastjson2', speedup: 1.07 },
    { label: 'Gson', speedup: 1.16 },
    { label: 'SnakeYAML', speedup: 1.57 }
  ]"
/>

<BenchmarkBars
  comparison="Clients POJO 读取 · 原生后端 / CompiledBinder · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 3.15 },
    { label: 'Jackson 3', speedup: 3.56 },
    { label: 'Fastjson2', speedup: 1.05 },
    { label: 'Gson', speedup: 2.47 },
    { label: 'SnakeYAML', speedup: 1.67 }
  ]"
/>

</div>

对于较简单的 Users 模型，Compiled Binding 的表现接近原生后端；对于强类型的 Clients 模型，部分后端获得更明显的收益。实际结果取决于操作和模型。例如，Fastjson2 在 100KB Users POJO **写入**测试中的比值为 **1.05×**。SnakeYAML 测量的是 YAML 而非 JSON，因此应在**同一后端内部**比较，而不是直接拿 JSON 和 YAML 的数据对比。完整测试还包括 Map、JSON-P、独立读写操作以及 1/10/100KB 的输入规模。

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · 2026 年 12 月 13 日。3 个独立 fork，取最快两个的均值，两个 seed 等权汇总；托管 Runner 探索性结果（提交 82cdf162e79a）。比值均在各后端各自的 Runner Job 内计算。</small>

[数据绑定完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/binding-benchmark.md)

## GraalVM Native Image 数据绑定 {#binding-on-graalvm-native-image}

Compiled Binding 也支持在 GraalVM **Native Image AOT 可执行程序**中运行。下面的并行 Native Image 基准，比较 Users 和 Clients 两种模型在 **100KB POJO 读取**中的表现，对照对象是第三方原生库直接绑定。

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Users POJO 读取 · 原生后端 / CompiledBinder · Native Image AOT · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 1.35 },
    { label: 'Jackson 3', speedup: 6.52 },
    { label: 'Fastjson2', speedup: 5.75 },
    { label: 'Gson', speedup: 1.16 }
  ]"
/>

<BenchmarkBars
  comparison="Clients POJO 读取 · 原生后端 / CompiledBinder · Native Image AOT · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 3.30 },
    { label: 'Jackson 3', speedup: 8.16 },
    { label: 'Fastjson2', speedup: 3.54 },
    { label: 'Gson', speedup: 2.58 }
  ]"
/>

</div>

Native Image 与上面的 JVM 基准使用不同的运行时及执行环境。这些比值仅比较**同一次 AOT 基准中的不同实现**，不能据此推断 JVM 与 Native Image 的相对速度。Map 类型的负载通常只有较小差距。

<small>v1.5.5-SNAPSHOT · GraalVM Community 25.5.5.0.3 · Native Image -O2 · 2026 年 12 月 13 日。共享一个可执行程序，4 个后端并行任务；每个测试案例运行 3 个独立 Native 进程，取最快两个的均值。托管 Runner 探索性结果（提交 82cdf162e79a）。</small>

[GraalVM Native Image 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/binding-native-benchmark.md)

## JSONPath 导航 {#jsonpath-navigation}

SJF4J 可直接在 Map、List、JsonNode 和 POJO 上执行 JSONPath。对于 **100KB Map/List 输入**，下面五种查询形态中，SJF4J Runtime 和 CompiledNavigator 均快于 Jayway JsonPath。比较使用相同的已解析输入和可复用路径。

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Jayway JsonPath / SJF4J Runtime · 100KB Map/List"
  :items="[
    { label: '直接查找', speedup: 6.34 },
    { label: '通配符', speedup: 5.95 },
    { label: '过滤器', speedup: 6.03 },
    { label: '后代选择', speedup: 5.35 },
    { label: '切片', speedup: 5.19 }
  ]"
/>

<BenchmarkBars
  comparison="Jayway JsonPath / CompiledNavigator · 100KB Map/List"
  :items="[
    { label: '直接查找', speedup: 25.24 },
    { label: '通配符', speedup: 10.71 },
    { label: '过滤器', speedup: 8.93 },
    { label: '后代选择', speedup: 6.95 },
    { label: '切片', speedup: 12.61 }
  ]"
/>

</div>

对于普通 POJO，直接Compiled 属性访问耗时 **1.84 ns/op**，而 SJF4J Runtime 为 **71.34 ns/op**，比值 **38.83×**。100KB POJO 的Compiled 过滤器比 Runtime 快 **5.21×**。在测量的测试集中，对于可比较的 Map/JsonNode 查询，Runtime 和 Compiled 均在 **30/30** 个案例中快于 Jayway；对于 Map/JsonNode/POJO 查询，Compiled 在 **43/45** 个案例中快于 Runtime，10KB 和 100KB 的 JsonNode 过滤查询除外。

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · 2026 年 12 月 9 日。所有测试组均使用 Intel Xeon 6975P-C。3 个独立 fork，取最快两个的均值；托管 Runner 探索性结果（提交 f44911b7）。查询执行不包含路径解析。</small>

[JSONPath 导航完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/path-benchmark.md)


## JSONPath 流式导航 {#jsonpath-streaming-navigation}

SJF4J 可以通过生成的流式解析器直接导航序列化 JSON 输入，无需先将完整文档物化为 Map/List 树。下面分别比较**单结果 Get** 与 Jackson 树及流式 API 的性能，以及六种 JSON 后端上的**多结果 Find** 性能。

<div class="benchmark-bars-pair">

<BenchmarkBars
  scale="log"
  comparison="Jackson 基准 / SJF4J Streaming · 1 MiB User Get"
  :items="[
    { label: 'Head · Jackson Tree', speedup: 3905.442 },
    { label: 'Head · Jackson Reader.at', speedup: 1.188 },
    { label: 'Tail · Jackson Tree', speedup: 1.618 },
    { label: 'Tail · Jackson Reader.at', speedup: 1.030 }
  ]"
/>

<BenchmarkBars
  scale="log"
  comparison="Raw Runtime / Streaming Early · 1 MiB Find Users"
  :items="[
    { label: 'Jackson 2 · Head', speedup: 1559.35 },
    { label: 'Jackson 2 · Tail', speedup: 1.55 },
    { label: 'Jackson 3 · Head', speedup: 1528.44 },
    { label: 'Jackson 3 · Tail', speedup: 1.52 },
    { label: 'Fastjson2 · Head', speedup: 75.33 },
    { label: 'Fastjson2 · Tail', speedup: 2.21 },
    { label: 'Gson · Head', speedup: 1529.84 },
    { label: 'Gson · Tail', speedup: 1.86 },
    { label: 'JSON-P · Head', speedup: 1458.59 },
    { label: 'JSON-P · Tail', speedup: 1.74 },
    { label: 'Simple · Head', speedup: 1160.37 },
    { label: 'Simple · Tail', speedup: 2.21 }
  ]"
/>

</div>

对于 Get，Jackson Tree 需要解析并物化完整文档，而 Jackson `Reader.at` 与 SJF4J Streaming 均直接从序列化输入执行导航。对于 Find，Streaming Early 使用默认的提前终止模式，并与相同后端上的 SJF4J Raw Runtime 对比。**Head** 表示目标数据位于大型无关数组之前，**Tail** 表示目标数据位于该数组之后。因此，数据位置体现了能够跳过多少输入；Tail 结果则展示了即使需要读取文档大部分内容，避免构建完整树仍然带来的收益。

Get 对比使用 Jackson 2，查询单个 User 结果。Backends 对比查询八个 User 结果，覆盖 Jackson 2、Jackson 3、Fastjson2、Gson、JSON-P 和 Simple。比值均在各后端自己的 Runner 内计算，不能作为不同后端之间的绝对性能排名。两张图均使用对数坐标，以便同时展示 Head 和 Tail 的结果。

<small>v1.5.5-SNAPSHOT · Temurin 25 · JMH · December 15, 2026. 完整 JMH 测试，3 个独立 fork，延迟取最快两个的均值。Get 比较 JSON Pointer Get 实现；Backends 比较 JSONPath Find 实现。工作负载详情、绝对延迟、内存分配和原始结果请参阅完整报告。</small>

[Streaming Get 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/streaming-get-benchmark.md) · [Streaming Navigator Backends 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/streaming-navigator-backends.md)

## JSON Schema 校验 {#json-schema-validation}

JSON Schema 可以直接校验 Java 对象，无须先构建中间 JSON 树。下图使用相同的预构建 Creek 测试数据，比较 `@CompiledValidator` 与 SJF4J Runtime 的**纯校验**性能。

<BenchmarkBars
  comparison="SJF4J Runtime / CompiledValidator · 仅校验"
  :items="[
    { label: 'POJO', speedup: 53.6 },
    { label: 'Map', speedup: 2.31 }
  ]"
/>

对于单独的 **Jackson2 JsonNode** 工作负载，SJF4J Runtime 比 NetworkNT 快 **2.41×**。没有对应的 NetworkNT POJO 或 Compiled JsonNode 测量结果，因此这些案例没有合并到图表中。

在往返测试中，**CompiledBinder + CompiledValidator** 完成序列化、反序列化和校验共需 **5.888 µs/op**；普通 Jackson2 仅完成序列化和反序列化（**不含校验**）需 **7.024 µs/op**。两者工作内容不同，此处用于说明Compiled 组合路径的表现，**不能视为等价校验任务的对照**。

<small>v1.5.0 · Temurin 25 · JMH · 2026 年 11 月 9 日 · JSON Schema Draft 2020-12。</small>

[JSON Schema 校验完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-benchmark.md)

## 对象映射 {#object-mapping}

对于普通 POJO 映射，`@CompiledMapper` 的性能通常**接近 MapStruct**；对于嵌套结构或集合密集型负载，部分场景更快。但这并不意味着它相比已经编译优化的 Mapper 能普遍获得数量级的加速。

<BenchmarkBars
  comparison="MapStruct / CompiledMapper · 典型对象映射"
  :items="[
    { label: 'Classic Order', speedup: 1.05 },
    { label: 'Extended Order · 100KB', speedup: 1.31 },
    { label: 'Flat POJO', speedup: 0.98 },
    { label: 'ArrayList · 100KB', speedup: 1.45 },
    { label: 'LinkedList · 100KB', speedup: 0.93 }
  ]"
/>

在多数成对测试中，内存分配量也基本一致。ArrayList 更能受益于生成的按索引遍历；LinkedList 则是 CompiledMapper 在实测中更慢的案例。扩展版 Order 测试包含嵌套 Bean、Map、JsonObject 和 List 的转换。

<small>v1.5.1-SNAPSHOT · Temurin 25 · JMH · 2026 年 11 月 12 日。映射测试不包含 JSON Binding 和 JDBC 工作。</small>

[对象映射完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/mapping-benchmark.md)

## JDBC 结果映射 {#jdbc-result-mapping}

`@CompiledJdbcMapper` 通过可复用的预编译行 Mapper，生成从 ResultSet 到 Java 对象的直接映射。在 **12 列 Customer Account POJO** 测试数据中，其列表映射性能优于 Spring JDBC 的 `BeanPropertyRowMapper` 和 MyBatis 自动映射。

<BenchmarkBars
  comparison="框架 / CompiledJdbcMapper · POJO 列表"
  :items="[
    { label: 'Spring · 1,000 rows', speedup: 16.03 },
    { label: 'Spring · 100,000 rows', speedup: 15.92 },
    { label: 'MyBatis Auto · 1,000 rows', speedup: 7.34 },
    { label: 'MyBatis Auto · 100,000 rows', speedup: 7.37 }
  ]"
/>

完整测试还包括 **1、10 行**、record、Map、逐行映射、MyBatis 显式映射与游标。在 100,000 行时，相比 Spring 的 record 映射，SJF4J 的优势更大（**110.12×**），但这一结果仅针对该测试数据中的 `DataClassRowMapper`。

<small>v1.5.1-SNAPSHOT · Temurin 25 · JMH · 2026 年 11 月 13 日。包括 ResultSet 遍历与对象实例化，不包含 SQL 执行、连接建立或网络 I/O。</small>

[JDBC 结果映射完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/jdbc-mapping-benchmark.md)

## JSON Patch {#json-patch}

SJF4J 可直接在 Java 对象图上生成和应用 RFC 6902 补丁。**100KB Fabien Users** 基准使用预解析的输入，测量原地 Apply 和 Diff。Apply 在相同的 Jackson2 JsonNode 表示上比较 SJF4J 与 zjsonpatch；Diff 则在 Map/List 输入上比较 SJF4J 的 Indexed 和 Myers 策略。

<BenchmarkBars
  comparison="zjsonpatch / SJF4J Apply · SJF4J Indexed / Myers Diff · 100KB"
  :items="[
    { label: 'Apply · JsonNode', speedup: 7.94 },
    { label: 'Diff · Map/List', speedup: 2.46 }
  ]"
/>

在原地 Apply 测试中，SJF4J 的分配量约为 **1.5 KB/op**，而 zjsonpatch 为 **70.3 KB/op**。单独的 Map/List Apply 测试耗时 **2.21 µs/op**；zjsonpatch 没有对应的 Map/List API。在这组包含数组编辑的 Diff 测试中，Myers 生成 **133 个操作**，而 Indexed 生成 4,417 个操作。Diff 不计算跨库加速比：本次测量中 zjsonpatch 使用 JsonNode，SJF4J 使用 Map/List。

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · 2026 年 12 月 14 日。3 个独立 fork，取最快两个的均值；托管 Runner 探索性结果（提交 d1f743ede2a0）。Apply 测量共 21 个操作的正向与逆向往返执行；Diff 仅测量补丁生成。两组测试使用不同 CPU，不包含解析及补丁序列化。</small>

[JSON Patch 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/patch-benchmark.md)

## 第三方基准与兼容性测试 {#independent-benchmarks}

主仓库是基准配置、完整延迟和内存分配表、原始 JMH 结果及可复现说明的权威来源。上面的九个**完整基准报告**链接直接指向这些数据。

以下则是**独立的第三方比较或规范兼容性项目**，不是本页加速比数据的来源：

- [Java JSON Benchmark](https://github.com/fabienrenaud/java-json-benchmark) — 跨 JSON 库的数据绑定对比。
- [JSONPath Comparison](https://cburgmer.github.io/json-path-comparison/) — JSONPath 实现兼容性。
- [Creek Service](https://www.creekservice.org/json-schema-validation-comparison/) — JVM JSON Schema 校验比较。
- [Bowtie](https://bowtie.report/) — JSON Schema 规范兼容性测试。
- [Java Object Mapper Benchmark](https://github.com/arey/java-object-mapper-benchmark) — Java 对象映射框架比较。
