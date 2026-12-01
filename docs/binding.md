---
title: "Binding"
description: "Read and write JSON, YAML, and Java Properties with runtime and compiled APIs, multiple backends, and extensible Java object binding."
---

# Binding

SJF4J reads and writes **JSON, YAML, and Java Properties** using the same Java object model. Bind directly to POJOs, records, collections, or JSON-oriented nodes without requiring an intermediate tree.

Use **Runtime Binding** when the target type or configuration is selected at runtime, and **Compiled Binding** to generate specialized readers and writers for stable, declared types.

## Runtime Binding

### Basic usage

Use `Sjf4j` to read and write the same model across formats:

```java
public class User {
    public String name;
    public int age;
}

Sjf4j sjf = new Sjf4j();

User user = sjf.fromJson("{\"name\":\"Alice\",\"age\":30}", User.class);
String json = sjf.toJsonString(user);
String yaml = sjf.toYamlString(user);
Properties props = sjf.toProperties(user);

User restored = sjf.fromProperties(props, User.class);
```

Ordinary POJOs need neither a base class nor annotations. JSON and Properties have built-in implementations; YAML requires the SnakeYAML backend. Use `Sjf4j.global()` for the shared default instance, or `Sjf4j.builder()` for independent configuration.

## Compiled Binding

`@CompiledBinder` generates a Java implementation during annotation processing. See [Installation](/docs/installation) for setup.

### Define a binder

```java
@CompiledBinder(backend = Backend.JACKSON2)
public interface UserBinder {
    @Read User read(String json);
    @Read List<User> readList(String json);
    @Read User readStream(InputStream input);

    @Write String write(User user);
    @Write byte[] writeBytes(User user);
    @Write void writeStream(User user, OutputStream output);
}
```

Every abstract binding method must declare exactly one of `@Read` and `@Write`.

| Operation | Method signature |
| --- | --- |
| Read | One input parameter; non-void return type |
| Write to text or bytes | One value parameter; returns `String` or `byte[]` |
| Write to a stream | Value first, `Writer` or `OutputStream` second; returns `void` |

Read inputs are `String`, `byte[]`, `Reader` or `InputStream`. Generic container types may appear in signatures, but the binder interface itself cannot be generic; inherited abstract methods must resolve to concrete types.

### Use the generated implementation

```java
UserBinder binder = CompiledInstances.create(UserBinder.class);

User user = binder.read("{\"name\":\"Alice\",\"age\":30}");
byte[] bytes = binder.writeBytes(user);
```

The generated implementation is named `UserBinder_Impl`. Create it once and reuse it. Format, backend and binding policies are fixed per interface:

| Annotation attribute | Default | Purpose |
| --- | --- | --- |
| `format` | `Format.JSON` | JSON or YAML |
| `backend` | `Backend.AUTO` | Backend selected at compile time |
| `includeNulls` | `true` | Include null-valued object members on writes |
| `exactNumbers` | `false` | Preserve generic decimal/exponent numbers on reads |

For JSON, AUTO selects the first usable backend on the compilation classpath: Jackson 3, Jackson 2, Gson, Fastjson2, JSON-P, Simple. YAML uses Snake; select it with `@CompiledBinder(format = Format.YAML, backend = Backend.SNAKE)`. Java Properties is runtime-only.

Compiled binding specializes individual values: a known property can use direct generated code even if a different property needs dynamic resolution or Runtime fallback. Invalid statically known declarations can fail annotation processing. See [Compiled APIs](/docs/compiled#compilation-limits-and-fallback).

## Generic Types and Containers {#generic-types-and-streams}

Use `Class<T>` for a non-generic target, and `TypeReference<T>` to retain generic arguments at runtime:

```java
List<User> users = sjf.fromJson(
        "[{\"name\":\"Alice\",\"age\":30}]",
        new TypeReference<List<User>>() {});

Map<String, User> byId = sjf.fromJson(
        "{\"u1\":{\"name\":\"Alice\",\"age\":30}}",
        new TypeReference<Map<String, User>>() {});

User[] array = sjf.fromJson(
        "[{\"name\":\"Alice\"}]", User[].class);

Object raw = sjf.fromJson("{\"names\":[\"Alice\",\"Bob\"]}");
```

An untyped read uses the structural Java model (Map/List/scalars/null). A typed read recursively binds the declared element or value type; using `List.class` alone does not construct User elements. Compiled method signatures already carry the declared generic type.

| Java model | Binding behavior |
| --- | --- |
| `Map<String,T>` | JSON object; values bind as T |
| `List<T>`, `Set<T>`, Java arrays | JSON array; elements bind as T or the component type |
| `JsonObject`, `JsonArray` | Explicit JSON-oriented containers |
| POJO, record | Declared Java properties |
| JOJO (`JsonObject` subtype) | Declared properties plus optional dynamic members |
| JAJO (`JsonArray` subtype) | Runtime binding; can constrain element type |
| Enum, logical value | Scalar or codec-defined representation |

Use supported constructible collections and string map keys. Sets have Java set semantics, not ordered-list semantics. JAJO is currently rejected as a declared Compiled Binder read/write type; plain `JsonArray` is supported. See [Modeling (OBNT)](/docs/modeling) for the shared structural model.

## Object Binding

### Property discovery {#property-rules}

By default, `@NodeObject` uses identity naming and `PropertyStrategy.BEAN_FIELD`: bean accessors take precedence, with field fallback. Reading JSON requires a writable property or a creator parameter; writing JSON uses readable properties. These two directions need not expose the same members.

| `PropertyStrategy` | Discovery policy |
| --- | --- |
| `BEAN_ONLY` | Bean properties only |
| `FIELD_ONLY` | Field properties only |
| `BEAN_FIELD` (default) | Bean first, field fallback |
| `FIELD_BEAN` | Field first, bean fallback |

```java
@NodeObject(propertyStrategy = PropertyStrategy.FIELD_ONLY)
public class Account {
    public String name;
}
```

Unknown members are skipped for an ordinary POJO. Compiled Binding requires the selected accessors and creators to be accessible to generated Java code; do not assume reflective Runtime access is available in compiled code.

### Naming and aliases

`@NodeObject(naming = ...)` changes the default JSON name for a type. `@NodeProperty` can override the primary name and accept additional input names.

```java
@NodeObject(naming = NamingStrategy.SNAKE_CASE)
public class Account {
    @NodeProperty(value = "id", aliases = {"account_id"})
    public String accountId;

    public String displayName;
}

Account account = sjf.fromJson(
        "{\"account_id\":\"a1\",\"display_name\":\"Alice\"}", Account.class);
// account.accountId = "a1"
// sjf.toJsonString(account) uses "id" and "display_name"
```

Explicit property names take precedence over the naming strategy. Aliases are input names, not additional output members.

### Ignoring properties

`@NodeIgnore` excludes a property source from discovery.

```java
public class Credentials {
    public String user;

    @NodeIgnore
    public String internalToken;
}
```

| Annotation location | Effect |
| --- | --- |
| Field | Excludes that field source |
| Getter | Excludes that getter from reading the Java property |
| Setter | Excludes that setter from writing the Java property |
| Type | Excludes properties referencing that type |

Ignoring a getter or setter does not necessarily remove the entire property: another eligible accessor or field may still be selected. The property strategy determines the available sources.

### Constructors and factories

Use `@NodeCreator` to select a constructor or static factory instead of the default no-argument construction path. It is particularly useful for immutable models.

```java
public class Product {
    public final String id;
    public final int quantity;

    @NodeCreator
    public Product(@NodeProperty("id") String id,
                   @NodeProperty("quantity") int quantity) {
        this.id = id;
        this.quantity = quantity;
    }
}

Product product = sjf.fromJson(
        "{\"id\":\"p1\",\"quantity\":2}", Product.class);
```

A static factory can perform validation or normalization:

```java
public class ProductCode {
    public final String code;

    private ProductCode(String code) {
        this.code = code;
    }

    @NodeCreator
    public static ProductCode of(@NodeProperty("code") String code) {
        if (code == null || code.isEmpty()) {
            throw new IllegalArgumentException("code is required");
        }
        return new ProductCode(code);
    }
}

ProductCode code = sjf.fromJson("{\"code\":\"P1\"}", ProductCode.class);
```

Only one explicit creator may be selected per type. Parameters match input names or aliases; use `@NodeProperty` to avoid relying on retained parameter names (compile with `-parameters` when relying on Runtime parameter discovery). Creator arguments take precedence over ordinary property assignment. Other writable properties can be populated separately.

Java records use their component values for construction:

```java
public record Point(int x, int y) {}

Point point = sjf.fromJson("{\"x\":3,\"y\":4}", Point.class);
```

Records require a Java version that supports them. A type can be serializable through readable properties even when it has no usable creator for deserialization.

### Dynamic properties

A JOJO combines declared properties with unknown input members:

```java
public class Profile extends JsonObject {
    public String name;
}

Profile profile = sjf.fromJson(
        "{\"name\":\"Alice\",\"active\":true}", Profile.class);

String name = profile.name;
Boolean active = profile.getBoolean("active");
profile.put("verified", true);

String json = sjf.toJsonString(profile);
```

Declared members remain typed. Unknown members such as `active` and `verified` are dynamic; declared read-only properties do not become dynamic properties merely because they cannot be assigned.

```java
@NodeObject(readDynamic = false, writeDynamic = false)
public class FixedProfile extends JsonObject {
    public String name;
}
```

Both flags default to `true`. `readDynamic = false` skips undeclared input members; `writeDynamic = false` omits dynamic members during serialization without deleting them from the object. The flags are independent.

For a specialized array, Runtime Binding supports a JAJO:

```java
public class Labels extends JsonArray {
    @Override
    public Class<?> elementClass() {
        return String.class;
    }
}

Labels labels = sjf.fromJson("[\"java\",\"json\"]", Labels.class);
```

## Null Handling

A missing object member and an explicit JSON null are different inputs.

```java
public class Settings {
    public String theme = "light";
    public int retries = 3;
    public Integer timeout = 30;
}

Settings missing = sjf.fromJson("{}", Settings.class);
// theme = "light", retries = 3, timeout = 30

Settings explicit = sjf.fromJson(
        "{\"theme\":null,\"timeout\":null}", Settings.class);
// theme = null, retries = 3, timeout = null
```

| Read case | Behavior |
| --- | --- |
| Missing ordinary writable property | Retains the initialized value |
| Explicit null for a reference property | Assigns Java null |
| Explicit null for a primitive property | Not accepted by the direct primitive reader |
| Missing creator argument | Java default for primitives; null for references |
| Root null for reference target | Returns Java null |

Do not rely on primitive null coercion through alternate creator or fallback paths; use boxed types for nullable values. Binding does not enforce required properties automatically: use creator checks or [Validation](/docs/validating) for required or non-null constraints.

### Writing nulls

By default, null-valued object members are included. Configure Runtime Binding per `Sjf4j` instance:

```java
Sjf4j compact = Sjf4j.builder().includeNulls(false).build();
String json = compact.toJsonString(explicit);
// Null theme and timeout members are omitted; retries remains 3.
```

Configure Compiled Binding on the interface:

```java
@CompiledBinder(includeNulls = false)
public interface CompactBinder {
    @Write String write(Settings settings);
}
```

The policy applies to object members, including Map entries and dynamic members, not root nulls or null array elements. `@Write` is a marker annotation; separate binder interfaces can define different policies.

## Numeric Precision

By default, generic decimal and exponent literals are usually read as floating-point numbers. Enable `exactNumbers` to preserve them as `BigDecimal` when the target is `Object`, `Number` or an untyped container member.

```java
Sjf4j exact = Sjf4j.builder().exactNumbers(true).build();

Number value = exact.fromJson("0.123456789123456789", Number.class);
// BigDecimal("0.123456789123456789")

BigDecimal typed = sjf.fromJson("0.123456789123456789", BigDecimal.class);
```

Integral literals retain the backend's integral types. Explicit numeric target types such as `double`, `long` or `BigDecimal` are not changed by this setting. Choose an explicit `BigDecimal` target for known decimal fields; enable exact numbers when unknown or nested numeric values must retain their decimal precision.

```java
@CompiledBinder(exactNumbers = true)
public interface ExactBinder {
    @Read Object read(String json);
    @Read Map<String, Number> readMap(String json);
}
```

The compiled annotation controls all reads, including Runtime fallback, independently of an injected backend's node configuration. The default is `false` in both API styles. Exact decimal parsing may increase allocation and parsing cost.

## Polymorphic Binding

`@OneOf` selects a concrete subtype when reading polymorphic values. It supports discriminator-based and JSON-type selection. Runtime and Compiled Binding share the declaration contract, but direct compilation depends on the backend and the subtype.

### Discriminator key

Choose a subtype by a property in the current JSON object:

```java
@OneOf(discriminatorKey = "type", cases = {
    @OneOfCase(type = Login.class, when = "login"),
    @OneOfCase(type = Logout.class, when = "logout")
})
abstract class Event {
    public String type;
}

class Login extends Event {
    public String user;
}

class Logout extends Event {
    public String reason;
}

Event event = sjf.fromJson("{\"type\":\"login\",\"user\":\"Alice\"}", Event.class);
// event is a Login
```

The discriminator is an input field; SJF4J does not automatically insert it on writes. In this example, the inherited writable `type` property causes compiled reads to fall back for the OneOf value.

### Discriminator path

Use `discriminatorPath` when the discriminator is nested. The JSONPath is evaluated against the value being selected:

```java
class Envelope {
    @OneOf(discriminatorPath = "$.meta.kind", cases = {
        @OneOfCase(type = Login.class, when = "login"),
        @OneOfCase(type = Logout.class, when = "logout")
    })
    public Event payload;
}

Envelope envelope = sjf.fromJson(
        "{\"payload\":{\"meta\":{\"kind\":\"login\"},\"user\":\"Alice\"}}", Envelope.class);
// envelope.payload is a Login
```

### Parent discriminator

For a property-level OneOf, use `Scope.PARENT` to select the subtype from a sibling discriminator instead of a field within the value:

```java
public class Message {
    public String kind;

    @OneOf(scope = OneOf.Scope.PARENT, discriminatorKey = "kind", cases = {
        @OneOfCase(type = Login.class, when = "login"),
        @OneOfCase(type = Logout.class, when = "logout")
    })
    public Event payload;
}

Message message = sjf.fromJson(
        "{\"kind\":\"login\",\"payload\":{\"user\":\"Alice\"}}", Message.class);
// message.payload is a Login
```

Declare the sibling discriminator as a readable property. The current Runtime streaming implementation supports at most one PARENT OneOf field and discriminator key per class; PARENT is not supported on creator arguments or creator-bound fields.

### JSON type

Omit the discriminator to select by `JsonType` (JSON shape). Each subtype must have a distinct shape:

```java
class ValueHolder {
    @OneOf(cases = {
        @OneOfCase(type = String.class),
        @OneOfCase(type = Integer.class)
    })
    public Object value;
}

ValueHolder text = sjf.fromJson("{\"value\":\"hello\"}", ValueHolder.class);
ValueHolder number = sjf.fromJson("{\"value\":42}", ValueHolder.class);
// text.value is a String; number.value is an Integer
```

Key and path discriminators are mutually exclusive; path selection requires `CURRENT` scope. `ROOT` scope is not supported. A selected subtype must not declare another class-level OneOf or a direct PARENT OneOf property, but nested CURRENT OneOf properties (including collection elements) are supported. Unmatched values fail by default; `onNoMatch = OneOf.OnNoMatch.RETURN_NULL` returns null instead.

### Compiled OneOf support

The following modes describe how a valid read is executed, not different public APIs. Direct uses generated code, Dynamic resolves or buffers data while generated code remains in control, and Fallback delegates the relevant value or containing object to Runtime.

| Selection | Jackson 2 | Other backends |
| --- | --- | --- |
| CURRENT + distinct, known JSON types | Direct dispatch | Direct dispatch |
| CURRENT + unknown JSON shape | Fallback: OneOf value | Fallback: OneOf value |
| CURRENT + key, eligible subtype, discriminator first | Direct dispatch | Fallback: OneOf value |
| CURRENT + key, eligible subtype, discriminator later | Direct dispatch + Dynamic prefix buffering; complex prefix values may fall back | Fallback: OneOf value |
| CURRENT + key, ineligible subtype | Fallback: OneOf value | Fallback: OneOf value |
| CURRENT + path | Fallback: OneOf value | Fallback: OneOf value |
| PARENT property | Fallback: containing object | Fallback: containing object |

The optimized Jackson 2 key path requires accessible ordinary POJOs or records with a resolvable creator and no conflicting writable discriminator property or alias. A String creator argument for the discriminator can be supported. JOJO candidates and non-String discriminator creator arguments currently fall back. For best direct-read performance, place the discriminator first in the input object; later properties follow their normal typed read plans.

Invalid declarations (such as duplicate known shapes or discriminator values, incompatible subtype classes, or unsupported scopes) fail compilation when analyzed, rather than silently falling back. Prefix conversions and other fallback boundaries use Runtime metadata, not interface-local extensions.

On writes, eligible mapped actual classes can have direct generated branches; other cases use Runtime serialization. The read cases do not act as a whitelist of writable classes. Ensure the output contains the discriminator if it is needed for a subsequent read.

## Value Codecs

SJF4J includes codecs for `UUID`, `URI`, `Instant`, `LocalDate`, and other common values. Customize a value's representation with `@NodeProperty`:

```java
class EventRecord {
    @NodeProperty(valueFormat = "epochMillis")
    public Instant timestamp;

    @NodeProperty(valuePattern = "dd/MM/yyyy")
    public LocalDate date;
}
```

Define domain-specific values with `@NodeValue` on the value class or a custom `ValueCodec<V, R>`. See [Value Codecs](/docs/value-codecs) for named formats and Runtime registration. Compiled binders discover codec and external node fields on their interfaces and superinterfaces. A known local external adapter can construct supported mutable nodes on reads; external writes delegate to Runtime serialization. Local declarations do not register extensions globally; [Runtime fallback](/docs/compiled#compilation-limits-and-fallback) uses Runtime registrations.

## Stream Binding

Runtime and Compiled Binding handle one structured document per operation. Use streams to avoid an intermediate String or byte array when reading or writing files and network content.

```java
User loaded;
try (InputStream input = Files.newInputStream(Paths.get("user.json"))) {
    loaded = sjf.fromJson(input, User.class);
}

try (OutputStream output = Files.newOutputStream(Paths.get("user-copy.json"))) {
    sjf.toJson(output, loaded);
    // Alternatively: binder.writeStream(loaded, output);
}
```

| Format | Runtime inputs | Runtime outputs |
| --- | --- | --- |
| JSON | String, byte[], Reader, InputStream | String, byte[], Writer, OutputStream |
| YAML | String, Reader | String, byte[], Writer |
| Properties | Properties | Properties |

Caller-supplied streams and readers/writers remain owned by the caller. Binding completes the document and flushes output as required by the backend; close resources yourself, for example with try-with-resources. Byte streams use UTF-8 unless the backend overrides the corresponding factory. Binding and I/O failures are reported as unchecked `BindingException` for JSON/YAML Runtime and Compiled operations. File opening or closing by application code can still throw `IOException`.

## Backends and Streaming

SJF4J's binding semantics are independent of the underlying JSON/YAML library. Backends supply streaming parsers and generators; SJF4J handles Java object binding.

See [Backends & Formats](/docs/backends) for supported libraries, selection rules, and the [complete backend integration guide](/docs/backends#adding-a-backend). For third-party in-memory JSON trees, see [External Nodes](/docs/external-nodes).


## Configuration

Use `Sjf4j.builder()` to configure an instance and inject a native backend. For example, enable comments in Jackson 2's streaming parser:

```java
JsonFactory factory = new JsonFactory()
    .enable(JsonParser.Feature.ALLOW_COMMENTS);

Sjf4j sjf4j = Sjf4j.builder()
    .jsonProvider(Jackson2BinderProvider.of(factory))
    .includeNulls(false)
    .valueFormat(Instant.class, "epochMillis")
    .build();
```

`JsonFactory` controls Jackson's streaming parser and generator settings. The supplied factory is reused and adjusted in place by the binder (including charset detection and auto-close settings), so configure it before building the `Sjf4j` instance. This configuration does not change `Sjf4j.global()`.

### Configure a compiled backend

To customize native parser and generator settings in **Compiled Binding**, pass the matching backend binder when creating the implementation. For example, with `Backend.JACKSON2`:

```java
UserBinder binder = CompiledInstances.create(
    UserBinder.class, sjf4j.jsonBinder());
```

Native parser and generator settings come from the supplied backend. Compiled binding policies are defined by the binding annotations at compile time. Use `includeNulls` and `exactNumbers` on the interface, not on the injected backend or individual methods.

## Binding Compatibility

**SJF4J has its own binding contract**, even when using a native library's streaming backend. It is **not a drop-in replacement** for Jackson Databind or other object mappers.

SJF4J recognizes a limited set of third-party annotations:

| Library | Runtime Binding support |
| --- | --- |
| Jackson 2/3 | `@JsonProperty` (name), `@JsonAlias` (aliases), `@JsonCreator` (constructor/factory) |
| Fastjson2 | `@JSONField` (`name`, `alternateNames`), `@JSONCreator` (constructor/factory) |

**Compiled Binding** recognizes Jackson 2 `@JsonProperty`, `@JsonAlias`, `@JsonCreator`; Jackson 3 `@JsonProperty`; and Fastjson2 `@JSONField(name)`. SJF4J's `@NodeProperty` takes precedence.

Other annotations (such as `@JsonIgnore`, `@JsonInclude`, `@JsonTypeInfo`), `ObjectMapper` modules, and custom Jackson serializers are not applied. Before replacing an existing mapper, check property names, null handling, polymorphism, value formats, and round-trip results.

## Performance

Compiled Binding generates specialized Java code to reduce runtime metadata lookup and generic dispatch. Performance depends on the backend, object model, and workload.

See the measurements and methodology in [Binding on the JVM](/docs/benchmarks#data-binding-on-the-jvm) and [Binding on GraalVM Native Image](/docs/benchmarks#binding-on-graalvm-native-image).

**API Reference (latest release):** [Sjf4j](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/Sjf4j.html) · [@CompiledBinder](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/binding/CompiledBinder.html) · [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html)
