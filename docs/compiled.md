---
title: "Compiled APIs"
description: "Generate specialized Java implementations at compile time for binding, navigation, validation, object mapping, and JDBC results."
---

# Compiled APIs

**Runtime Flexibility, Compiled Speed.** SJF4J can turn annotated Java interfaces into specialized implementations during compilation. The result is ordinary, readable Java source code that can be inspected, debugged, and optimized by the JVM.

Compiled APIs complement SJF4J's flexible runtime APIs. They are designed for stable operations where type information and expressions are known ahead of time.

## How It Works

Define an interface that describes what you want to do. SJF4J's annotation processor analyzes the interface and generates its implementation at build time.

<CompiledCodeComparison />

*The generated implementation above is a simplified illustration, not verbatim processor output.* In this example, `User` has an `Address address` property, and `Address` has a `String city` property.

Use the interface as you would any other Java API:

```java
UserNavigator navigator = CompiledInstances.create(UserNavigator.class);
String city = navigator.getCity(user);
```

The generated class is named `UserNavigator_Impl`. Its compiled methods can replace repeated path interpretation and generic dispatch with direct Java access where the model permits. Some operations still call SJF4J runtime support where necessary.

The process is straightforward: **declare an interface → compile the generated Java → call the implementation**. There is no separate bytecode interpreter or required intermediate JSON tree.

## Available Compiled APIs

The same compile-time programming model covers five capabilities:

| Annotation | Generated capability | Guide |
| --- | --- | --- |
| `@CompiledBinder` | Specialized reads and writes for selected formats and backends | [Binding](/docs/binding) |
| `@CompiledNavigator` | JSONPath access, querying, and updates | [Navigating](/docs/navigating) |
| `@CompiledValidator` | Validation of statically bound JSON Schemas | [Validating](/docs/validating) |
| `@CompiledMapper` | Java object-to-object mapping and updates | [Object Mapping](/docs/mapping) |
| `@CompiledJdbcMapper` | Direct JDBC `ResultSet`-to-object mapping | [JDBC Mapping](/docs/jdbc-mapping) |

Each annotation generates a dedicated `_Impl` class for its interface, but the supported method signatures and compilation rules differ by capability.

In particular, `@CompiledJdbcMapper` maps database columns directly rather than transforming a Java object graph. It can also prepare reusable, stateless `JdbcRowMapper<T>` instances from `ResultSetMetaData`. See the feature guides for the operation-specific APIs and examples.

## Getting Started

For dependencies and annotation processor setup, see [Installation](/docs/installation).

### Create and reuse instances

`CompiledInstances.create(...)` constructs a **new instance** of the generated implementation each time; it does not cache one for you. Applications may retain an instance, manage it through dependency injection, or declare a shared field on the interface:

```java
@CompiledNavigator
interface UserNavigator {
    UserNavigator INSTANCE = CompiledInstances.create(UserNavigator.class);

    @GetByPath("$.address.city")
    String getCity(User user);
}

String city = UserNavigator.INSTANCE.getCity(user);
```

Compiled binders may also accept a matching backend binder to customize native parser and generator settings. See [Binding](/docs/binding#configuration).

In **Spring Framework 6.2+**, `sjf4j-spring` registers generated interfaces via `@EnableSjf4j`. **Spring Boot 3.x** can use the Starter for the same behavior without extra configuration. Both support `@Autowired` instead of calling `CompiledInstances.create()`. See [Spring Integration](/docs/spring-integration).

### Inspect generated source

Generated Java uses the interface name with an `_Impl` suffix and appears in the normal annotation-processing output directory:

| Build tool | Typical generated source directory |
| --- | --- |
| Gradle | `build/generated/sources/annotationProcessor/java/main/` |
| Maven | `target/generated-sources/annotations/` |

Open the generated `UserNavigator_Impl.java` to inspect the actual code. It is regular Java source, so you can debug it with ordinary IDE tooling.

## Custom Extensions

Declare `ValueCodec<V, R>`, `ExternalNode<N, C>`, or `RegexEngine` fields directly on a compiled interface. The processor discovers them by type, without registration or an additional annotation.

```java
@CompiledBinder
interface OrderBinder {
    ValueCodec<Money, String> MONEY = MoneyCodecs.TEXT;

    @Read Order read(String json);
    @Write String write(Order order);
}
```

| Compiled API | [ValueCodec](/docs/value-codecs) | [ExternalNode](/docs/external-nodes) | [RegexEngine](/docs/validating#custom-regex-engines) |
| --- | --- | --- | --- |
| Binder | ✓ | ✓ | — |
| Mapper | ✓ | ✓ | — |
| JDBC Mapper | ✓ | — | — |
| Navigator | ✓ | ✓ | ✓ |
| Validator | ✓ | ✓ | ✓ |

### Sharing extensions

Use ordinary Java interface inheritance to share extension fields:

```java
interface AppExtensions {
    ValueCodec<Money, String> MONEY = MoneyCodecs.TEXT;
}

@CompiledBinder
interface OrderBinder extends AppExtensions {
    @Read Order read(String json);
}
```

Only the compiled interface and its superinterfaces are searched. Unrelated interfaces are not scanned. Codec formats must be unambiguous, external adapter roots must not overlap, and only one regex engine may be declared.

## Runtime vs. Compiled

Choose the API style based on how much of the operation is known before execution:

| | Runtime APIs | Compiled APIs |
| --- | --- | --- |
| Definition | Selected and configured at runtime | Declared in annotated interfaces |
| Expressions and types | Can be dynamic | Must satisfy static compilation rules |
| Execution | General-purpose structural processing | Specialized generated Java |
| Setup | No annotation processor | Annotation processing during the build |
| Best suited for | Dynamic or ad hoc operations | Stable, frequently executed operations |

Both operate on SJF4J's [OBNT (Object-Based Node Tree)](/docs/modeling), so adopting compiled APIs does not require adopting a separate Java object model.

### Extension scope

Both API styles share OBNT, but resolve extensions independently:

| Extension | Compiled execution | Runtime execution |
| --- | --- | --- |
| ValueCodec | Interface fields and built-ins | ValueRegistry |
| ExternalNode | Interface fields and built-ins | ExternalRegistry |
| RegexEngine | Selected engine | Runtime-configured engine |

Generated code references interface-local extensions directly. These declarations do not register anything globally. Runtime type metadata is resolved and cached independently by `TypeRegistry`.

### Compilation limits and fallback

**Not every runtime feature can be generated as direct Java code.** Unsupported operations may produce compiler diagnostics rather than silently changing behavior.

Fallback is **capability-specific**, not a universal switch. For example:

- `@CompiledNavigator(fallback = true)` permits runtime evaluation for certain `@FindByPath` filters.
- `@CompiledValidator(fallback = true)` can delegate unsupported schema checks to the runtime `SchemaPlan`; its default is `false`, which rejects unsupported constructs during compilation.

Fallback uses Runtime semantics, including any generated code that delegates type resolution to `TypeRegistry`. Interface-local value codecs and external node adapters are not propagated. Register them separately if the same behavior is needed at runtime.

Regex engines are an exception: generated predicates and their runtime fallback use the same selected engine.

Consult the relevant feature guide for operation-specific compilation limits.

## Performance

Compiled APIs generate specialized Java code to reduce runtime overhead for supported operations. Results vary by workload; see [Benchmarks](/docs/benchmarks) for measurements and methodology.

**API Reference (latest release):** [CompiledInstances](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/CompiledInstances.html) · [@CompiledNavigator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/path/CompiledNavigator.html) · [@CompiledMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/CompiledMapper.html) · [@CompiledValidator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/CompiledValidator.html)
