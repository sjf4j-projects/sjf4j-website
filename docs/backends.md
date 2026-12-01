---
title: "Backends & Formats"
description: "Choose and configure JSON and YAML backends, understand format boundaries, and integrate custom formats."
---

# Backends & Formats

SJF4J provides a unified API for JSON, YAML, and Java Properties while letting you choose the underlying parser and writer.

A format defines the document representation; a backend supplies the parser and generator for that format. Java object binding follows SJF4J's own [OBNT model](/docs/modeling) and [Binding](/docs/binding) contract, not a third-party object mapper. Value encodings are configured separately through [Value Codecs](/docs/value-codecs).

## Supported Backends

| Format | Backend | SJF4J module |
| --- | --- | --- |
| JSON | Jackson 3.x | `sjf4j-backend-jackson3` |
| JSON | Jackson 2.x | `sjf4j-backend-jackson2` |
| JSON | Gson | `sjf4j-backend-gson` |
| JSON | Fastjson2 | `sjf4j-backend-fastjson2` |
| JSON | JSON-P | `sjf4j-backend-jsonp` |
| JSON | Simple (built-in) | `sjf4j-core` |
| YAML | SnakeYAML | `sjf4j-backend-snake` |
| Properties | Built-in | `sjf4j-core` |

Add the desired SJF4J backend module; its native library is included transitively. JSON-P also includes a default runtime implementation. With only `sjf4j-core`, JSON and Properties are available, but YAML requires a YAML provider. For example, with Jackson 2.x:

```kotlin
implementation("org.sjf4j:sjf4j-core:{version}")
implementation("org.sjf4j:sjf4j-backend-jackson2:{version}")
```

See [Installation](/docs/installation) for Maven, backend library versions, and other modules.

## Backend Selection

**Choose a backend by declaring its SJF4J backend module as a dependency.** For example, add `sjf4j-backend-jackson2` to use Jackson 2. The module brings in its native library; having Jackson itself on the classpath does not install the SJF4J adapter.

- No optional JSON backend module: use the built-in Simple backend.
- One optional JSON backend module: use that backend by default.
- Multiple optional JSON backend modules: choose one explicitly or rely on the default priority order.

Only when multiple built-in optional JSON backends are available does their relative priority matter:

Jackson 3 → Jackson 2 → Gson → Fastjson2 → JSON-P

Runtime discovers installed providers through `ServiceLoader` and selects the highest-priority available provider for each format. Custom providers may define their own priority. Simple is the JSON fallback when no optional provider is available. `Backend.AUTO` applies the built-in order at compile time, among installed adapters.

### Select a Runtime backend {#select-a-runtime-backend}

With a single optional JSON backend module, no additional configuration is needed. When multiple backend modules are installed, different Sjf4j instances can explicitly use different providers:

```java
Sjf4j jackson = Sjf4j.builder()
        .jsonProvider(new Jackson2BinderProvider())
        .build();

Sjf4j gson = Sjf4j.builder()
        .jsonProvider(new GsonBinderProvider())
        .build();

String json = jackson.toJsonString(user);
User restored = gson.fromJson(json, User.class);
```

Both use SJF4J binding rules. Selecting a provider on one instance does not change another instance or `Sjf4j.global()`.

To explicitly choose Simple even when optional adapters are installed:

```java
Sjf4j simple = Sjf4j.builder()
        .jsonProvider(BinderProvider.of(
                org.sjf4j.binding.Format.JSON, 0, SimpleJsonBinder::new))
        .build();
```

### Select a Compiled backend {#select-a-compiled-backend}

Add the desired backend module to the compilation classpath. The default `Backend.AUTO` selects it when it is the only usable optional backend for the format; with multiple candidates it applies the built-in priority order. Custom Runtime providers are not considered. Specify a backend when using multiple adapters or injecting native configuration:

```java
@CompiledBinder(backend = Backend.JACKSON2)
interface UserJson {
    @Read User read(String json);
}
```

The selected backend is fixed for the generated implementation. Changing the Runtime classpath or default provider does not change it. The chosen adapter and native library must remain available at runtime.

### Inspect the selected backend {#inspect-the-selected-backend}

```java
Sjf4j sjf = new Sjf4j();
System.out.println(sjf.jsonBinder().getClass().getName());

for (BinderProvider provider : BinderFactory.providers(
        org.sjf4j.binding.Format.JSON)) {
    System.out.println(provider.getClass().getName()
            + ": available=" + provider.isAvailable()
            + ", priority=" + provider.priority());
}
```

`BinderFactory.providers(format)` lists discovered providers, including unavailable ones. Simple is a built-in fallback and is not a ServiceLoader provider. Provider discovery and automatic selection occur once. A missing optional library can make a provider unavailable; configuration and linkage failures are not treated as a request to silently switch to another backend.

For Compiled Binding, inspect the generated `_Impl` class to see which backend was selected. See [Compiled APIs](/docs/compiled).

## Backend Configuration {#backend-configuration}

Native configuration and SJF4J binding configuration are separate. Native parser/generator options control how documents are read and written (for example, accepted JSON syntax and output formatting). SJF4J controls property binding, null inclusion, numeric precision and value formats.

### Native configuration entry points {#native-configuration-entry-points}

| Backend | Provider factory | Native configuration |
| --- | --- | --- |
| Jackson 3 | `Jackson3BinderProvider.of(factory)` | Jackson 3 JsonFactory |
| Jackson 2 | `Jackson2BinderProvider.of(factory)` | Jackson 2 JsonFactory |
| Gson | `GsonBinderProvider.of(gson)` | Gson |
| Fastjson2 | `Fastjson2BinderProvider.of(readerContext, writerContext)` | JSONReader.Context, JSONWriter.Context |
| JSON-P | `JsonpBinderProvider.of(provider)` | JsonProvider |
| SnakeYAML | `SnakeBinderProvider.of(loaderOptions, dumperOptions)` | LoaderOptions, DumperOptions |

For example, enable comments in Jackson 2 while independently omitting null object members:

```java
JsonFactory factory = new JsonFactory()
        .enable(JsonParser.Feature.ALLOW_COMMENTS);

Sjf4j sjf = Sjf4j.builder()
        .jsonProvider(Jackson2BinderProvider.of(factory))
        .includeNulls(false)
        .build();
```

Configure native objects before constructing the SJF4J instance. Some adapters adjust the supplied native objects in place to preserve SJF4J's streaming and resource-ownership contracts. A native object mapper's custom serializers, deserializers and modules are not automatically SJF4J binding extensions.

### Configure a Compiled backend {#configure-a-compiled-backend}

Pass the matching backend Binder when creating a generated binder. The backend must match the one selected during compilation:

```java
@CompiledBinder(backend = Backend.JACKSON2, includeNulls = false)
public interface UserJson {
    @Read User read(String json);
    @Write String write(User user);
}

UserJson binder = CompiledInstances.create(
        UserJson.class, sjf.jsonBinder());
```

The supplied Binder carries native parser/generator configuration. The generated interface determines compiled binding options such as includeNulls and exactNumbers; it does not inherit the Runtime instance's NodeConfig. See [Binding configuration](/docs/binding#configuration).

## Data Formats {#data-formats}

| Format | Runtime | Compiled | Document model |
| --- | --- | --- | --- |
| JSON | Yes | Yes | JSON-compatible values |
| YAML | Requires YAML provider | SnakeYAML | JSON-compatible values expressed as YAML |
| Properties | Built-in | No | Object-rooted structure with string leaves |

### JSON {#json}

JSON is available without any optional backend. JSON byte inputs and outputs use UTF-8 with the built-in backends. Use String or Reader/Writer when character encoding is managed externally. For stream ownership and typed binding, see [Binding](/docs/binding).

### YAML {#yaml}

Install `sjf4j-backend-snake` to read and write YAML. A Runtime without a YAML provider fails when a YAML operation is invoked.

```java
Sjf4j sjf = new Sjf4j();

Object config = sjf.fromYaml(
        "server:\n  host: localhost\n  port: 8080\n");

String json = sjf.toJsonString(config);
String yaml = sjf.toYamlString(config);
```

The same structural model can be serialized as JSON or YAML. SnakeYAML binding supports JSON-compatible mapping, sequence and scalar values, not arbitrary YAML object graphs:

- Mapping keys must be strings. Quote a key or scalar that would otherwise resolve to a number, Boolean or non-JSON tag.
- Anchors, aliases and non-JSON-compatible tags are rejected.
- Document formatting, comments and YAML graph identity are not preserved by object binding.

For compile-time YAML binding, use `@CompiledBinder(format = Format.YAML, backend = Backend.SNAKE)`, with Format from the binding annotation package. See [Binding](/docs/binding#bind-yaml).

### Java Properties {#java-properties}

Properties is a flat string representation of an object graph. No backend dependency is needed.

```java
Properties properties = new Properties();
properties.setProperty("server.port", "8080");
properties.setProperty("tags[0]", "dev");
properties.setProperty("tags[1]", "test");

JsonObject config = (JsonObject) sjf.fromProperties(properties);
String port = config.getJsonObject("server").getString("port");
Properties flattened = sjf.toProperties(config);
```

Nested names use dots, array elements use nonnegative indexes, and names containing literal dots or brackets can use quoted bracket syntax such as `['a.b']`.

Properties does not preserve all JSON information. The root must be an object; scalar leaves read as strings, and writes stringify scalar leaves. Null object members and empty containers are omitted; null or empty array elements, sparse indexes and scalar/container collisions are rejected. Properties is not a lossless interchange format. Use JSON or YAML when node types and null/empty-container distinctions matter.

Typed reads and the optional `PropertiesBinder` customization are Runtime features. See [Binding](/docs/binding#java-properties).

## Custom Formats and Streaming

SJF4J separates **structural binding** from the underlying parser and writer. A backend implements the `StreamingParser` and `StreamingGenerator` contracts; SJF4J handles binding to supported OBNT models. This section is for backend implementers; ordinary applications only need to choose and configure a backend.

```mermaid
flowchart TD
    A["JSON / YAML / ..."] --> B["Streaming backends"]
    B --> C["Runtime Binding"]
    B --> D["Compiled Binding"]
    C --> E["Java object models"]
    D --> E
```

### Example: Gson

Gson exposes a small streaming API through `JsonReader` and `JsonWriter`. SJF4J's adapter translates those operations into its own streaming contract. For example, these methods come directly from the Gson adapter (other required methods omitted):

```java
// GsonParser extends StreamingParser
@Override
public void readObjectStart() throws IOException {
    reader.beginObject();
}

@Override
public String readString() throws IOException {
    return nextIfNull() ? null : reader.nextString();
}

// GsonGenerator extends StreamingGenerator
@Override
public void writeObjectStart() throws IOException {
    writer.beginObject();
}

@Override
public void writeStringValue(String value) throws IOException {
    writer.value(value);
}
```

`GsonBinder` creates these adapters from Gson's native readers and writers. `GsonBinderProvider` exposes the binder through `ServiceLoader`, so applications can use the normal `Sjf4j` API without any Gson-specific binding code.

| Layer | Gson implementation | Responsibility |
| --- | --- | --- |
| Native streaming | `JsonReader` / `JsonWriter` | Read and write JSON tokens |
| SJF4J streaming | `GsonParser` / `GsonGenerator` | Translate streaming operations |
| Binding | `GsonBinder` | Create the parser and generator adapters |
| Discovery | `GsonBinderProvider` | Register the backend for selection |

### Adding a Backend

To integrate another streaming library or format:

1. **Adapt the stream.** Extend `StreamingParser` and `StreamingGenerator` to translate the native reader/writer into SJF4J's object, array, member-name, scalar, and null operations. Preserve the token-consumption contracts documented by those classes.
2. **Create a binder.** Extend `Binder<Parser, Generator>` and implement `createParser(Reader)` and `createGenerator(Writer)`. Add native byte-stream implementations if needed; the base class provides default stream and string helpers.
3. **Expose a provider.** Implement `BinderProvider` with a `Format`, selection `priority()`, and `create(NodeConfig)`. Pass the supplied config into the binder.
4. **Register and test.** Add the provider to `META-INF/services/org.sjf4j.binding.BinderProvider`. Test round trips, nulls, nested values, error handling, and stream ownership.

For example, a JSON provider for a `MyJsonBinder` implementation:

```java
public final class MyJsonProvider implements BinderProvider {
    @Override public Format format() { return Format.JSON; }
    @Override public int priority() { return 350; }
    @Override public Binder<?, ?> create(NodeConfig config) {
        return new MyJsonBinder(config);
    }
}
```

Its service file contains the provider's fully qualified class name:

```text
# src/main/resources/META-INF/services/org.sjf4j.binding.BinderProvider
com.example.MyJsonProvider
```

`priority()` matters only for automatic runtime provider selection through `BinderFactory`: higher priorities win, and ties for an available format are rejected. It is ignored when selecting a provider explicitly with `Sjf4j.builder().jsonProvider(...)` or using a compiled backend. Use `Format.JSON`, `Format.YAML`, or a custom identifier such as `Format.of("com.example:toml")`. Custom formats can be resolved through `BinderFactory`; the `Sjf4j` facade exposes built-in JSON, YAML, and Properties entry points. For example, after installing a provider for a custom format:

```java
Binder<?, ?> toml = BinderFactory
        .provider(org.sjf4j.binding.Format.of("com.example:toml"))
        .create(NodeConfig.DEFAULT);

User user = (User) toml.readNode(input, User.class);
String output = toml.writeNodeAsString(user);
```

The provider must implement the format itself; a format identifier does not add parsing or writing support.

### Compiled Backend Support

Custom `BinderProvider` implementations work with **Runtime** binding, but are not automatically supported by `@CompiledBinder`. Compiled backends are currently registered in SJF4J's annotation processor.

To contribute support for a new compiled backend, start with [`Backend`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-core/src/main/java/org/sjf4j/annotation/binding/Backend.java) and [`BackendCatalog`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-processor/src/main/java/org/sjf4j/processor/binding/BackendCatalog.java), then adapt code generation as needed in [`ReadEmitter`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-processor/src/main/java/org/sjf4j/processor/binding/ReadEmitter.java) and [`WriteEmitter`](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-processor/src/main/java/org/sjf4j/processor/binding/WriteEmitter.java). Include generated-code and round-trip tests.

**Contributions are welcome.** Open a [GitHub issue](https://github.com/sjf4j-projects/sjf4j/issues) to discuss an integration or submit a pull request.

For working directly with a library's *existing in-memory node tree*, use [External Nodes](/docs/external-nodes) instead. For a complete reference implementation, see [GsonBinder](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/binding/GsonBinder.java) and [GsonParser](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-backend-gson/src/main/java/org/sjf4j/backend/gson/binding/GsonParser.java).

**API Reference (latest release):** [BinderFactory](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/BinderFactory.html) · [BinderProvider](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/BinderProvider.html) · [StreamingParser](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/StreamingParser.html) · [StreamingGenerator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/StreamingGenerator.html)
