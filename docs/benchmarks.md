---
title: "Benchmarks"
description: "Measured SJF4J performance across data binding, navigation, schema validation, object mapping, JDBC mapping, JSON Patch, and GraalVM Native Image."
---

# Benchmarks

<p class="benchmark-lead">
  Runtime flexibility, compiled speed — backed by measured results.
  Explore representative JMH comparisons here, then follow the full reports for
  workload definitions, absolute latency, allocation, source code, and raw results.
</p>

## Performance at a Glance

<BenchmarkHighlights />

## Data Binding on JVM {#data-binding-on-jvm}

On the JVM, `@CompiledBinder` specializes the selected JSON or YAML backend
at compile time. The following charts compare **100KB POJO reads** on two models:
**Users** (ordinary scalar fields and nested objects) and **Clients** (typed
values including UUIDs, date/time types, decimals, and enums).

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Users POJO Read · Direct backend / CompiledBinder · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 1.24 },
    { label: 'Jackson 3', speedup: 1.26 },
    { label: 'Fastjson2', speedup: 1.07 },
    { label: 'Gson', speedup: 1.16 },
    { label: 'SnakeYAML', speedup: 1.57 }
  ]"
/>

<BenchmarkBars
  comparison="Clients POJO Read · Direct backend / CompiledBinder · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 3.15 },
    { label: 'Jackson 3', speedup: 3.56 },
    { label: 'Fastjson2', speedup: 1.05 },
    { label: 'Gson', speedup: 2.47 },
    { label: 'SnakeYAML', speedup: 1.67 }
  ]"
/>

</div>

Compiled Binding stays close to direct backend performance on the simpler
Users model, with larger gains on strongly typed Clients for some backends.
Results depend on the operation and model: for example, 100KB Users POJO
writes on Fastjson2 measure **1.05×** against direct binding. SnakeYAML
measures YAML rather than JSON; compare implementations within each backend,
not JSON against YAML. The full suite also covers Maps, JSON-P, separate
reads/writes, and 1/10/100KB inputs.

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · December 13, 2026. Best 2 Mean of 3 independent forks, two seeds; exploratory hosted-runner results (commit 82cdf162e79a). Ratios compare implementations within each backend runner job.</small>

[Data Binding Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/binding-benchmark.md)

## Binding on GraalVM Native Image

Compiled binding also runs in GraalVM **Native Image AOT executables**.
The parallel Native Image benchmark compares **100KB POJO reads** for both
Users and Clients against direct third-party library binding.

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Users POJO Read · Direct backend / CompiledBinder · Native Image AOT · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 1.35 },
    { label: 'Jackson 3', speedup: 6.52 },
    { label: 'Fastjson2', speedup: 5.75 },
    { label: 'Gson', speedup: 1.16 }
  ]"
/>

<BenchmarkBars
  comparison="Clients POJO Read · Direct backend / CompiledBinder · Native Image AOT · 100KB"
  :items="[
    { label: 'Jackson 2', speedup: 3.30 },
    { label: 'Jackson 3', speedup: 8.16 },
    { label: 'Fastjson2', speedup: 3.54 },
    { label: 'Gson', speedup: 2.58 }
  ]"
/>

</div>

Native Image uses a different runtime and execution environment from the
JVM measurements above. These ratios compare implementations **within the
same AOT benchmark**, not JVM speed against Native Image speed. Map workloads
typically show much smaller differences.

<small>v1.5.5-SNAPSHOT · GraalVM Community 25.5.5.0.3 · Native Image -O2 · December 13, 2026. One shared executable, four parallel backend jobs; Best 2 Run Mean of 3 independent native processes per case. Exploratory hosted-runner results (commit 82cdf162e79a).</small>

[GraalVM Native Image Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/binding-native-benchmark.md)

## JSONPath Navigation

SJF4J executes JSONPath queries directly on Maps, Lists, JsonNodes, and POJOs.
For **100KB Map/List inputs**, both SJF4J Runtime and CompiledNavigator are faster than Jayway JsonPath
across these five query shapes, with the same pre-parsed input and reusable paths.

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Jayway JsonPath / SJF4J Runtime · 100KB Map/List"
  :items="[
    { label: 'Direct lookup', speedup: 6.34 },
    { label: 'Wildcard', speedup: 5.95 },
    { label: 'Filter', speedup: 6.03 },
    { label: 'Descendant', speedup: 5.35 },
    { label: 'Slice', speedup: 5.19 }
  ]"
/>

<BenchmarkBars
  comparison="Jayway JsonPath / CompiledNavigator · 100KB Map/List"
  :items="[
    { label: 'Direct lookup', speedup: 25.24 },
    { label: 'Wildcard', speedup: 10.71 },
    { label: 'Filter', speedup: 8.93 },
    { label: 'Descendant', speedup: 6.95 },
    { label: 'Slice', speedup: 12.61 }
  ]"
/>

</div>

On ordinary POJOs, a direct compiled property lookup takes **1.84 ns/op**
versus **71.34 ns/op** for SJF4J Runtime (**38.83×**). For 100KB POJOs, the compiled filter is **5.21×** faster than Runtime. In the measured suite, Runtime and Compiled each beat Jayway in **30/30**
comparable Map/JsonNode queries. Compiled beat Runtime in **43/45**
Map/JsonNode/POJO queries; Runtime was faster on the 10KB and 100KB JsonNode filters.

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · December 9, 2026. Intel Xeon 6975P-C for all groups. Best 2 Mean of 3 independent forks; exploratory hosted-runner results (commit f44911b7). Query execution excludes path parsing.</small>

[JSONPath Navigation Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/path-benchmark.md)

## JSONPath Streaming Navigation

SJF4J navigates serialized JSON directly, without building a full node tree.
The charts compare single-result Get with Jackson and multi-result Find across five backends.

SJF4J Streaming supports full JSONPath (RFC 9535). This Get benchmark uses JSON Pointer because Jackson's `ObjectReader.at` supports only JSON Pointer.

<div class="benchmark-bars-pair">

<BenchmarkBars
  scale="log"
  comparison="Jackson baseline / SJF4J Streaming · 1 MiB User Get"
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

Get compares Jackson Tree and `Reader.at` with SJF4J Streaming for **Head** and **Tail**.
Backends compares early-terminating Find with Raw Runtime for **Head** across four backends.
Ratios are measured within each backend, not as cross-backend rankings.

<small>v1.5.5-SNAPSHOT · Temurin 25 · JMH · December 15, 2026. Full JMH runs with three independent forks; latency uses Best 2 Mean. Get compares JSON Pointer Get implementations; Backends compares JSONPath Find implementations. See each report for workload details, absolute latency, allocation, and raw results.</small>

[Path Streaming Benchmark](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/path-streaming-benchmark.md) · [Path Streaming Backends](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/path-streaming-backends.md)

## JSON Schema Validation

SJF4J validates Java objects directly. The Creek benchmark compares validation
on pre-parsed POJOs, Maps and Jackson2 JsonNodes, plus POJO binding roundtrips
with and without validation.

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="Runtime / Compiled · NetworkNT / Runtime · validation only"
  scale="log"
  :items="[
    { label: 'POJO · Runtime / Compiled', speedup: 53.6 },
    { label: 'Map · Runtime / Compiled', speedup: 2.31 },
  ]"
/>

<BenchmarkBars
  comparison="Jackson2 baseline / CompiledBinder + CompiledValidator · POJO roundtrip"
  :items="[
    { label: 'Jackson2 · without validation', speedup: 1.19 },
    { label: 'Jackson2 + Runtime validation', speedup: 1.83 }
  ]"
/>

</div>

The two validation charts compare equivalent input representations. The
NetworkNT JsonNode result is reported separately because it is not comparable
to the POJO and Map rows: on the same Jackson2 JsonNode, NetworkNT takes
**9.758 µs/op** and SJF4J Runtime takes **4.051 µs/op** (NetworkNT / Runtime:
**2.41×**).

For the roundtrip chart, **CompiledBinder + CompiledValidator** is the fixed
denominator (**5.888 µs/op**). The two numerators are plain Jackson2 without
validation (**7.024 µs/op**) and Jackson2 + Runtime validation (**10.779 µs/op**).
Ratios are numerator latency / denominator latency; above 1× means the compiled
roundtrip is faster.

**CompiledBinder + CompiledValidator** completes serialization, deserialization
and validation in **5.888 µs/op**, even **1.19× faster** than plain Jackson2
serialization and deserialization **without validation** (7.024 µs/op).

<small>v1.5.0 · Temurin 25 · JMH · November 9, 2026 · JSON Schema Draft 2020-12.</small>

[JSON Schema Validation Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-benchmark.md)

## Schema Streaming Validation

SJF4J validates serialized JSON directly without building a complete node tree.
Both benchmarks measure end-to-end parsing and validation.

<div class="benchmark-bars-pair">

<BenchmarkBars
  comparison="NetworkNT / Streaming · Runtime / Streaming · Creek"
  :items="[
    { label: 'NetworkNT', speedup: 4.11 },
    { label: 'SJF4J Runtime', speedup: 1.76 }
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

The Creek comparison uses Jackson2 and includes localized fallback. Streaming
allocates **3,797 B/op** versus NetworkNT's **31,861 B/op** (an **8.39×**
reduction factor). The Direct backend workload consumes the entire valid
document; ratios compare implementations within each backend.

With early rejection, Streaming can stop at the first validation failure:
for an invalid first record in the 1 MiB workload, Jackson2 Streaming is
**25,700.89×** faster than Raw Runtime, which parses the complete input.

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · December 16, 2026 · JSON Schema Draft 2020-12 (Creek). Full JMH runs with three independent forks; latency uses Best 2 Mean. Schema preparation is excluded.</small>

[Schema Streaming Benchmark](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-streaming-benchmark.md) · [Schema Streaming Backends](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-streaming-backends.md)

## Object Mapping

`@CompiledMapper` is generally **close to MapStruct** on ordinary POJO mapping
and can be faster on nested or collection-heavy workloads. It is not intended
to imply an order-of-magnitude speedup over an already compiled mapper.

<BenchmarkBars
  comparison="MapStruct / CompiledMapper · representative object mappings"
  :items="[
    { label: 'Classic Order', speedup: 1.05 },
    { label: 'Extended Order · 100KB', speedup: 1.31 },
    { label: 'Flat POJO', speedup: 0.98 },
    { label: 'ArrayList · 100KB', speedup: 1.45 },
    { label: 'LinkedList · 100KB', speedup: 0.93 }
  ]"
/>

The same test suite reports near-identical allocation in most paired
workloads. ArrayList benefits more from generated indexed traversal, while
LinkedList is a measured case where CompiledMapper is slower. The extended
Order workload exercises nested Beans, Maps, JsonObjects, and list conversion.

<small>v1.5.1-SNAPSHOT · Temurin 25 · JMH · November 12, 2026. Mapping excludes JSON binding and JDBC work.</small>

[Object Mapping Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/mapping-benchmark.md)

## JDBC Result Mapping

`@CompiledJdbcMapper` generates direct ResultSet-to-object mapping with a
prepared, reusable row mapper. On the **12-column Customer Account POJO**
fixture, its list-mapping path is faster than Spring JDBC's
`BeanPropertyRowMapper` and MyBatis automatic mapping.

<BenchmarkBars
  comparison="Framework / CompiledJdbcMapper · POJO List"
  :items="[
    { label: 'Spring · 1,000 rows', speedup: 16.03 },
    { label: 'Spring · 100,000 rows', speedup: 15.92 },
    { label: 'MyBatis Auto · 1,000 rows', speedup: 7.34 },
    { label: 'MyBatis Auto · 100,000 rows', speedup: 7.37 }
  ]"
/>

The full benchmark also covers **1 and 10 rows**, records, Maps, row-by-row
mapping, and MyBatis explicit mappings and cursors. At 100,000 rows, Spring
Record mapping shows a much larger advantage for SJF4J (**110.12×**), but
that result is specific to `DataClassRowMapper` on this fixture.

<small>v1.5.1-SNAPSHOT · Temurin 25 · JMH · November 13, 2026. Includes ResultSet traversal and object materialization; excludes SQL execution, connection setup, and network I/O.</small>

[JDBC Result Mapping Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/jdbc-mapping-benchmark.md)

## JSON Patch

SJF4J generates and applies RFC 6902 patches directly on Java object graphs.
The **100KB Fabien Users** benchmark measures in-place Apply and Diff on
pre-parsed inputs. Apply compares SJF4J with zjsonpatch on the same
Jackson2 JsonNode representation; Diff compares SJF4J's Indexed and Myers
strategies on Map/List inputs.

<BenchmarkBars
  comparison="zjsonpatch / SJF4J Apply · SJF4J Indexed / Myers Diff · 100KB"
  :items="[
    { label: 'Apply · JsonNode', speedup: 7.94 },
    { label: 'Diff · Map/List', speedup: 2.46 }
  ]"
/>

For in-place Apply, SJF4J allocates about **1.5 KB/op** compared with
**70.3 KB/op** for zjsonpatch. The separate Map/List Apply workload takes
**2.21 µs/op**; zjsonpatch has no equivalent Map/List API.
For Diff, Myers generates **133 operations** instead of Indexed's 4,417
on this array-edit workload. No cross-library Diff speedup is claimed:
zjsonpatch uses JsonNode, while SJF4J uses Map/List in these measurements.

<small>v1.5.5-SNAPSHOT · Temurin 25.0.5.1 · JMH · December 14, 2026. Best 2 Mean of 3 independent forks; exploratory hosted-runner results (commit d1f743ede2a0). Apply measures a 21-operation forward/inverse round-trip; Diff measures patch generation only. Apply and Diff ran on different CPUs. Parsing and patch serialization are excluded.</small>

[JSON Patch Benchmarks](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/patch-benchmark.md)

## Independent Benchmarks

The main repository is the source of truth for benchmark configuration,
complete latency and allocation tables, raw JMH results, and reproducibility
notes. The eleven **Benchmarks** links above lead directly to those reports.

For additional context, the following are **separate third-party comparison
and compliance projects**, not the sources of the speedup figures on this page:

- [Java JSON Benchmark](https://github.com/fabienrenaud/java-json-benchmark) — cross-library JSON binding.
- [JSONPath Comparison](https://cburgmer.github.io/json-path-comparison/) — JSONPath implementation compatibility.
- [Creek Service](https://www.creekservice.org/json-schema-validation-comparison/) — JVM JSON Schema validation comparisons.
- [Bowtie](https://bowtie.report/) — JSON Schema specification compliance.
- [Java Object Mapper Benchmark](https://github.com/arey/java-object-mapper-benchmark) — object-mapping frameworks.
