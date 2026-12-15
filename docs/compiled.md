---
title: "Compiled APIs"
description: "Generate specialized Java implementations at compile time for binding, navigation, validation, object mapping, and JDBC results."
---

# Compiled APIs

**Runtime Flexibility, Compiled Speed.** SJF4J can turn annotated Java interfaces into specialized implementations during compilation. The result is ordinary, readable Java source code that can be inspected, debugged, and optimized by the JVM.

Compiled APIs complement SJF4J's flexible Runtime APIs. Both operate on the same [OBNT model](/docs/modeling) and share its property, value and polymorphism semantics within each operation's contract. Use Compiled APIs for stable operations where types, expressions or schemas are known ahead of time; use Runtime APIs when these inputs need to vary dynamically.

## How It Works

Define an interface that describes what you want to do. SJF4J's annotation processor analyzes the interface and generates its implementation at build time.

<CompiledCodeComparison />

*The generated implementation above is a simplified illustration, not verbatim processor output.* In this example, `User` has an `Address address` property, and `Address` has a `String city` property.

Use the interface as you would any other Java API:

```java
UserNavigator navigator = CompiledInstances.create(UserNavigator.class);
String city = navigator.getCity(user);
```

The generated class is named `UserNavigator_Impl`. Its methods can replace repeated path interpretation and generic dispatch with direct Java access where the model permits. A method may combine specialized access with shared Runtime operations when part of the model is dynamic. Compilation specializes the operation, not the Java model itself.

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

## Defining and Using Compiled Interfaces {#getting-started}

Add `sjf4j-processor` to the annotation processor path, alongside the normal SJF4J dependencies in your project. See [Installation](/docs/installation) for Gradle and Maven configuration. The processor is a build-time dependency; generated code uses the regular SJF4J libraries at runtime.

### Declare operations {#declare-operations}

Annotate an interface with the appropriate `@Compiled...` annotation and declare abstract methods using the corresponding operation annotations or signatures. Ordinary Java default methods can compose generated methods, and static methods stay on the interface.

```java
@CompiledNavigator
public interface UserNavigator {
    @GetByPath("$.address.city")
    String getCity(User user);

    default boolean livesIn(User user, String city) {
        return Objects.equals(getCity(user), city);
    }
}
```

Use concrete declared types wherever possible. Annotated interfaces and generated method signatures must satisfy the operation-specific type rules. A public field or accessor can often be accessed directly; private implementation details are not automatically available to generated code. Follow the relevant guide for member access and construction rules.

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

Create instances once where practical rather than repeatedly constructing them in a hot loop. The generated implementation may initialize reusable metadata, regex patterns or validation plans. If a matching backend binder is supplied to `CompiledInstances.create(type, backendBinder)`, native parser/generator customization is retained, but compiled settings such as `includeNulls` and `exactNumbers` come from `@CompiledBinder`. See [Binding](/docs/binding#configuration).

In **Spring Framework 6.2+**, `sjf4j-spring` registers generated interfaces via `@EnableSjf4j`. **Spring Boot 3.x with Spring Framework 6.2+** can use the Starter for the same behavior without extra configuration. Both support `@Autowired` instead of calling `CompiledInstances.create()`. See [Spring Integration](/docs/spring-integration).

### Inspect generated source

Generated Java uses the interface name with an `_Impl` suffix and appears in the normal annotation-processing output directory:

| Build tool | Typical generated source directory |
| --- | --- |
| Gradle | `build/generated/sources/annotationProcessor/java/main/` |
| Maven | `target/generated-sources/annotations/` |

Open the generated `UserNavigator_Impl.java` to inspect the actual code. It is regular Java source, so you can debug it with ordinary IDE tooling.

### Recompile when declarations change {#recompile-when-declarations-change}

Changes to model declarations, operation annotations or extension fields require recompilation of the affected interfaces. Compiled Validator also analyzes schema resources during compilation: changing a schema file alone may not trigger Java annotation processing. Track schema resources as build inputs, or perform a clean rebuild when they change.

If `CompiledInstances.create()` reports a missing implementation, check that the processor is configured for the source set, compilation succeeded, and the generated class is included in the application's classpath. The factory does not generate a replacement at runtime.

## Custom Extensions

Declare `ValueCodec<V, R>`, `ExternalNode<N, C>` or `RegexEngine` fields directly on a Compiled interface. The processor discovers these extensions from the declared field types, without global registration or an extra discovery annotation. `@NodeValue` on a codec field is optional and selects a named format or default. Model annotations such as `@NodeProperty` and `@OneOf` remain declarations on the Java model itself; they are not extension fields.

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

Only the Compiled interface and its superinterfaces are searched for custom fields; unrelated interfaces are not scanned. This means two Compiled interfaces may choose different extensions for the same Java model without changing global behavior.

| Extension | Declaration rules |
| --- | --- |
| ValueCodec | Concrete value and raw classes; unique format names and at most one declared default per value type |
| ExternalNode | Declare `ExternalNode<N, C>` with concrete node and child classes; root types must not overlap |
| RegexEngine | At most one engine in the interface's extension scope |

Native OBNT representations cannot be replaced by custom codecs or adapters. Built-in codecs are available automatically. See the linked extension guides for their individual contracts.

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
| ValueCodec | Class-level value annotations, interface fields and built-in codecs | Class-level value annotations and ValueRegistry |
| ExternalNode | Interface-local adapter declarations | ExternalRegistry, including installed backend integrations |
| RegexEngine | Engine declared on the interface, or the operation's default | Runtime-configured engine |

Generated code can reference interface-local extensions directly. These declarations do not register anything globally. Likewise, a Runtime registration is not a compile-time declaration: annotation processing cannot infer arbitrary registrations executed by application startup code.

For example, use the same codec field in both scopes when necessary:

```java
// Only if Runtime operations also need this codec:
ValueRegistry.register(AppExtensions.MONEY, "", false);

Sjf4j sjf = new Sjf4j();

// The compiled declaration is inherited independently:
OrderBinder binder = CompiledInstances.create(OrderBinder.class);
```

A statically typed operation uses the model and extensions visible to its Compiled interface. Unknown values (for example, a property declared as Object) and operations delegated to general Runtime APIs use Runtime metadata. Thus a codec registered only at runtime does not automatically turn a statically compiled POJO into a logical Value Node. The inverse is also true: a local codec or adapter does not become available to unrelated Runtime operations.

Built-in backend binding and dynamic access may handle supported native tree representations through their Runtime support without a local adapter declaration. Local discovery is needed for statically selected custom adapter operations; see [External Nodes](/docs/external-nodes).

### Compilation limits and fallback

Compiled operations preserve the meaning of shared OBNT concepts within their operation-specific contracts. They do not promise that every Runtime operation can be generated. In particular, binding, mapping, navigation and validation use different property, construction and mutation rules where their public contracts differ.

A generated method may use direct typed access, dynamic node access, or delegate a semantic unit to a Runtime operation. Dynamic access (such as accessing a member of an Object-typed value) does not by itself mean fallback: the surrounding operation can still be generated.

Fallback is capability-specific, not a universal switch:

| Compiled API | Runtime delegation |
| --- | --- |
| Binder | May delegate values or containing objects (including the root) to Runtime binding |
| Mapper | May use Runtime conversion for selected values; no whole-method fallback option |
| JDBC Mapper | May use Runtime conversion for selected columns; no general row-mapper fallback |
| Navigator | `fallback = true` permits unsupported find predicates to use Runtime evaluation; traversal remains generated |
| Validator | `fallback = true` permits a whole validation method to delegate to SchemaPlan, and is required for ValidationResult methods |

For Navigator and Validator, `fallback` defaults to false. Invalid declarations and unsupported operations outside the permitted fallback boundary are rejected rather than silently ignored. Fallback is not a retry mechanism for invalid input.

General Runtime delegation uses Runtime metadata, as described in [Extension scope](#extension-scope). RegexEngine selection is shared with the corresponding predicate or validation fallback. Consult the relevant feature guide for the supported signatures, operations and limitations.

Full [Optional](/docs/modeling#optional) support is currently limited to Runtime APIs.

## Performance

Compiled APIs generate specialized Java code to reduce repeated interpretation, type resolution and generic dispatch. Prefer concrete property and element types, stable declarations, and reusable instances when practical. Dynamic portions of a model remain useful; a Compiled operation does not have to be entirely direct to benefit from specialization. Results vary by workload; see [Benchmarks](/docs/benchmarks) for measurements and methodology.

## Dynamic Compiler {#dynamic-compiler}

`sjf4j-dynamic-compiler` is an optional tool for generating and compiling Java implementations at runtime, primarily for testing, benchmarking and evaluation. It is not required by Runtime APIs or ordinary annotation-processed Compiled APIs, and is not recommended as a default application dependency.

Currently it provides dynamic JSON Schema validation. `SchemaCompiler` accepts a schema known only at runtime, invokes the same annotation processor used by `@CompiledValidator`, compiles the generated Java in memory using javac, and loads the implementation through a dedicated class loader.

```java
DynamicValidator validator =
        SchemaCompiler.compile("{\"type\":\"integer\",\"minimum\":18}");
boolean valid = validator.isValid(21);
```

The returned validator supports `isValid` and `requireValid`. Unsupported schemas fail compilation by default; Runtime fallback must be explicitly enabled. This allows compiled validation to be evaluated on external schema collections without preparing annotated Java interfaces for each schema in advance.

### Compilation cost {#dynamic-compilation-cost}

Dynamic compilation is substantially more expensive than preparing a Runtime validation plan. An illustrative [JMH Quick run](https://github.com/sjf4j-projects/sjf4j/actions/runs/48864558850) measured the following one-time costs on GitHub Actions (Linux, JDK 25.0.5.1, JMH 1.37, one fork, three warmup and five single-shot measurement iterations):

| Schema | Runtime preparation | Dynamic compilation | Runtime allocation | Dynamic allocation |
| --- | ---: | ---: | ---: | ---: |
| Simple object | 0.47 ms | 135 ms | 13.5 KB | 28.1 MB |
| Nested object with array and `$ref` | 1.24 ms | 149 ms | 24.3 KB | 30.8 MB |

Runtime preparation includes parsing and planning; dynamic compilation includes generation, javac compilation and class loading. Allocation is cumulative Java heap allocation per operation (`gc.alloc.rate.norm`, decimal KB/MB), not peak memory, retained heap or Metaspace usage. These are warm-JVM diagnostic measurements, not cold-start timings or a performance guarantee. Actual costs vary with schema complexity and the JVM.

Once compiled, the validator executes generated Java code rather than invoking javac for each validation. In the same diagnostic run, its steady-state validation latency was close to that of the equivalent build-time Compiled Validator. Compile once and reuse the validator; use Runtime Validation when schemas change frequently.

### JVM requirements and lifecycle {#dynamic-compiler-requirements}

- Requires a JDK (Java 8+) or a JVM runtime image that includes the system Java compiler and required JAR filesystem provider. Check `SchemaCompiler.isAvailable()`.
- Supports ordinary classpaths and file-based URL class loaders; nested executable JARs, module-path-only dependencies and GraalVM Native Image dynamic compilation are not supported.
- Compilation is synchronous. There is no implicit cache, automatic fallback or background compilation. Each compilation has its own class loader; dropping all references allows its classes to become eligible for unloading, subject to JVM garbage collection.

The optional artifact is `org.sjf4j:sjf4j-dynamic-compiler`. See the [Dynamic Compiler module documentation](https://github.com/sjf4j-projects/sjf4j/tree/main/sjf4j-dynamic-compiler) for API imports, configuration and benchmark commands.

**API Reference (latest release):** [CompiledInstances](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/CompiledInstances.html) · [@CompiledBinder](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/binding/CompiledBinder.html) · [@CompiledJdbcMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/jdbc/CompiledJdbcMapper.html) · [@CompiledNavigator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/path/CompiledNavigator.html) · [@CompiledMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/CompiledMapper.html) · [@CompiledValidator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/CompiledValidator.html)
