---
title: "性能基准"
description: "SJF4J 在数据绑定、导航、Schema 校验、对象映射、JDBC 映射、JSON Patch 和 GraalVM Native Image 下的性能测量。"
translationSourceSha: "dd1d6a9b3608c3a8196848223d3a918bddbc7768"
---

# 性能基准 {#benchmarks}

<p class="benchmark-lead">
  运行时灵活，编译期高效——以实测数据为依据。
  本页展示有代表性的 JMH 对比；完整报告提供工作负载定义、绝对延迟、内存分配、源码和原始结果。
</p>

## 性能概览 {#performance-at-a-glance}

<BenchmarkHighlights />

## JVM 数据绑定 {#data-binding-on-jvm}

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

## GraalVM Native Image 绑定 {#binding-on-graalvm-native-image}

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

SJF4J 使用生成的流式解析器直接导航序列化 JSON，无需构建完整节点树。下面比较单结果 Get 与 Jackson 的性能，以及五种后端上的多结果 Find。

SJF4J Streaming 支持完整的 JSONPath 语法（RFC 9535）。本次 Get 基准使用 JSON Pointer，因为 Jackson 的 `ObjectReader.at` 仅支持 JSON Pointer。

<div class="benchmark-bars-pair">

<BenchmarkBars
  scale="log"
  comparison="Jackson 基准 / SJF4J Streaming · 1 MiB User Get"
  suffix="x"
  :integer-above="1000"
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
  :integer-above="1000"
  :items="[
    { label: 'Jackson 2 · Head', speedup: 1559.35 },
    { label: 'Jackson 3 · Head', speedup: 1528.44 },
    { label: 'Fastjson2 · Head', speedup: 75.33 },
    { label: 'Gson · Head', speedup: 1529.84 },
    { label: 'JSON-P · Head', speedup: 1458.59 },
  ]"
/>

</div>

Get 比较 Jackson Tree、`Reader.at` 与 SJF4J Streaming 在 **Head** 和 **Tail** 位置的表现。Backends 比较四种后端在 **Head** 场景下提前终止 Find 与 Raw Runtime 的性能；加速比仅在各自后端内计算，不代表后端之间的排名。

<small>v1.5.5-SNAPSHOT · Temurin 25 · JMH · December 15, 2026. 完整 JMH 测试，3 个独立 fork，延迟取最快两个的均值。Get 比较 JSON Pointer Get 实现；Backends 比较 JSONPath Find 实现。工作负载详情、绝对延迟、内存分配和原始结果请参阅完整报告。</small>

[Path Streaming Benchmark 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/path-streaming-benchmark.md) · [Path Streaming Backends 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/path-streaming-backends.md)

## JSON Schema 校验 {#json-schema-validation}

SJF4J 可直接校验 Java 对象。Creek 基准比较已解析的 POJO、Map、Jackson2 JsonNode 和 Corvus JsonDocument 的校验性能，以及包含或不包含校验的 POJO 绑定往返性能。

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Runtime / Compiled · 仅校验"
  scale="log"
  :items="[
    { label: 'POJO · Runtime / Compiled', speedup: 44.42 },
    { label: 'Map · Runtime / Compiled', speedup: 5.65 },
  ]"
/>

<BenchmarkBars
  comparison="Baseline / CompiledBinder + CompiledValidator · POJO 往返"
  :items="[
    { label: 'Jackson2 · without validation', speedup: 1.17 },
    { label: 'Jackson2 + Corvus', speedup: 1.49 },
    { label: 'Jackson2 + NetworkNT', speedup: 3.89 }
  ]"
/>

</div>

在相同的预解析 Jackson2 JsonNode 上，NetworkNT 耗时 **7.165 µs/op**，SJF4J Runtime 为 **2.869 µs/op**（**2.50×**）。Corvus 校验其自身预解析的 JsonDocument 耗时 **0.122 µs/op**；不同输入表示不可直接等同比较。

**CompiledBinder + CompiledValidator** 完成序列化、反序列化和校验仅需 **4.942 µs/op**，比不含校验的 Jackson2（5.764 µs/op）快 **1.17×**。右图还比较 Jackson2 配合 Corvus 和 NetworkNT 校验的性能，均为完整往返链路，而非单独校验耗时。

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · 2026 年 12 月 18 日。3 个独立 fork，取最快两个的均值；Validation 与 Roundtrip 使用不同 Runner。</small>

[JSON Schema 校验完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-benchmark.md)

## Schema 流式校验 {#json-schema-streaming-validation}

SJF4J 可直接校验序列化 JSON，无须构建完整节点树。两组基准均测量端到端解析和校验性能。

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="NetworkNT / Streaming · 解析与校验"
  :items="[
    { label: 'Creek', speedup: 5.71 },
    { label: 'StyleCop', speedup: 2.84 },
    { label: 'Gitpod Configuration', speedup: 4.24 },
    { label: 'Ansible Meta', speedup: 4.81 },
    { label: 'OpenAPI', speedup: 3.03 }
  ]"
/>

<BenchmarkBars
  comparison="Raw Runtime / Streaming · 1 MiB · Direct"
  :items="[
    { label: 'Jackson 2', speedup: 1.81 },
    { label: 'Jackson 3', speedup: 1.70 },
    { label: 'Fastjson2', speedup: 2.30 },
    { label: 'Gson', speedup: 1.48 }
  ]"
/>

</div>

左图使用相同的序列化输入，在五种 Schema 工作负载中比较 NetworkNT 与 Dynamic Compiled Streaming。完整报告也包含 Corvus，其在五组测试中均快于 Streaming。Direct 后端测试完整读取有效文档，比值仅在各自数据集或后端内计算。

Streaming 可在首次校验失败时提前终止：1 MiB 文档的首条记录无效时，Jackson2 Streaming 比需要解析完整输入的 Raw Runtime 快 **25,700.89×**。

<small>v1.5.5-SNAPSHOT · Temurin 25 · JMH · 2026 年 12 月 18 日（Schema 工作负载）、12 月 16 日（后端）。3 个独立 fork，取最快两个的均值。不含 Schema 准备，比值在各自 Runner 内计算。</small>

[Schema Streaming Benchmark 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-streaming-benchmark.md) · [Schema Streaming Backends 完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-streaming-backends.md)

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

主仓库是基准配置、完整延迟和内存分配表、原始 JMH 结果及可复现说明的权威来源。上面的十一个**完整基准报告**链接直接指向这些数据。

以下则是**独立的第三方比较或规范兼容性项目**，不是本页加速比数据的来源：

- [Java JSON Benchmark](https://github.com/fabienrenaud/java-json-benchmark) — 跨 JSON 库的数据绑定对比。
- [JSONPath Comparison](https://cburgmer.github.io/json-path-comparison/) — JSONPath 实现兼容性。
- [Creek Service](https://www.creekservice.org/json-schema-validation-comparison/) — JVM JSON Schema 校验比较。
- [Bowtie](https://bowtie.report/) — JSON Schema 规范兼容性测试。
- [Java Object Mapper Benchmark](https://github.com/arey/java-object-mapper-benchmark) — Java 对象映射框架比较。
