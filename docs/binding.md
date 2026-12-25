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
User fromYaml = sjf.fromYaml(yaml, User.class);
Properties props = sjf.toProperties(user);

User restored = sjf.fromProperties(props, User.class);
```

Ordinary POJOs need neither a base class nor annotations. JSON and Properties have built-in implementations; YAML requires the SnakeYAML backend. Use `Sjf4j.global()` for the shared default instance, or `Sjf4j.builder()` for independent configuration.

### JSON and YAML

The typed read methods accept a class or a `TypeReference`. Omit the target type when the structure is not known ahead of time.

```java
Object data = sjf.fromJson("{\"name\":\"Alice\",\"age\":30}");
JsonObject object = sjf.fromJson("{\"name\":\"Alice\"}", JsonObject.class);

User fromYaml = sjf.fromYaml("""
        name: Alice
        age: 30
        """, User.class);
String yaml = sjf.toYamlString(fromYaml);
```

The same property and value rules apply to JSON and YAML. The format controls the representation on the wire, not which Java properties are selected. See [Stream Binding](#stream-binding) for the available input and output forms.

### Java Properties

Properties represents an object as flat string keys and values. Nested object members use dots and array elements use indexes.

```java
Properties props = new Properties();
props.setProperty("server.host", "localhost");
props.setProperty("server.port", "8080");
props.setProperty("tags[0]", "dev");
props.setProperty("tags[1]", "test");

JsonObject config = (JsonObject) sjf.fromProperties(props);
String host = config.getJsonObject("server").getString("host");
String port = config.getJsonObject("server").getString("port");

Properties flattened = sjf.toProperties(config);
// server.host=localhost, server.port=8080, tags[0]=dev, tags[1]=test
```

Untyped Properties reads produce string leaves, even for numbers and booleans; a typed read then converts the structure to the declared Java model. Keys containing literal dots or brackets can be quoted, for example `['a.b']`.

Properties is not a lossless JSON representation: the root must be an object, null object members and empty containers are omitted, and null or empty array elements cannot be represented. Sparse indexes and conflicting paths fail with `BindingException`. Properties binding is Runtime-only.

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

An untyped read uses the structural Java model (Map/List/scalars/null). A typed read recursively binds the declared element or value type; using `List.class` alone does not construct User elements.

| Java model | Binding behavior |
| --- | --- |
| `Map<String,T>` | JSON object; values bind as T |
| `List<T>`, `Set<T>`, Java arrays | JSON array; elements bind as T or the component type |
| `JsonObject`, `JsonArray` | Explicit JSON-oriented containers |
| POJO, record | Declared Java properties |
| JOJO (`JsonObject` subtype) | Declared properties plus optional dynamic members |
| JAJO (`JsonArray` subtype) | Runtime binding; can constrain element type |
| Enum, logical value | Scalar or codec-defined representation |

Use supported constructible collections and string map keys. Sets have Java set semantics, not ordered-list semantics. See [Modeling (OBNT)](/docs/modeling) for the shared structural model.

### Nested generic types

Generic arguments are resolved recursively, including generic POJO properties.

```java
public class Page<T> {
    public List<T> items;
    public int total;
}

Page<User> page = sjf.fromJson(
        "{\"items\":[{\"name\":\"Alice\"}],\"total\":1}",
        new TypeReference<Page<User>>() {});
// page.items.get(0) is a User
```

Use `Object` or explicit JSON containers for data whose shape is not known ahead of time.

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
public class FieldAccount {
    public String name;
}
```

Unknown members are skipped for an ordinary POJO.

### Read-only and write-only properties

A getter-only property is available on serialization; a setter-only property is available on deserialization. The example uses `BEAN_ONLY` so fields do not provide alternative access.

```java
@NodeObject(propertyStrategy = PropertyStrategy.BEAN_ONLY)
public class Access {
    private String secret;

    public String getStatus() {
        return "active";
    }

    public void setSecret(String secret) {
        this.secret = secret;
    }
}

Access access = sjf.fromJson(
        "{\"status\":\"inactive\",\"secret\":\"token\"}", Access.class);
String json = sjf.toJsonString(access); // {"status":"active"}
```

The input `status` is ignored because it has no setter or creator argument. The input `secret` is passed to its setter but is not serialized. Public inherited fields and bean accessors also participate in property discovery; static members are not instance properties.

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
public class LoginCredentials {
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

For example, exclude a getter while retaining its setter so that a value is accepted from input but never written through that getter:

```java
@NodeObject(propertyStrategy = PropertyStrategy.BEAN_ONLY)
public class Credentials {
    private String token;

    @NodeIgnore
    public String getToken() {
        return token;
    }

    public void setToken(String token) {
        this.token = token;
    }
}

Credentials credentials = sjf.fromJson(
        "{\"token\":\"secret\"}", Credentials.class);
String json = sjf.toJsonString(credentials); // {}
```

Use `@NodeIgnore` on a type when properties of that type should be excluded from the binding model.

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

Only one explicit creator may be selected per type. A factory must be static and return a compatible instance. Parameters match input names or aliases; use `@NodeProperty` to avoid relying on retained parameter names (compile with `-parameters` when relying on Runtime parameter discovery). Input member order does not need to match parameter order. Creator arguments take precedence over ordinary property assignment. Other writable properties can be populated separately.

```java
Product missingQuantity = sjf.fromJson("{\"id\":\"p2\"}", Product.class);
// missingQuantity.quantity = 0

Product reordered = sjf.fromJson(
        "{\"quantity\":3,\"id\":\"p3\"}", Product.class);
// reordered.id = "p3", reordered.quantity = 3
```

A missing creator reference argument is null; a missing primitive argument receives its Java default. A repeated assignment to a creator argument is invalid.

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

### Typed JSON arrays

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
| Explicit null for an ordinary reference property | Assigns Java null |
| Explicit null for a Runtime Optional property | Corresponding empty Optional |
| Explicit null for a primitive property | Not accepted by the direct primitive reader |
| Missing creator argument | Java default for primitives; null for references |
| Root null for an ordinary reference target | Returns Java null |
| Root null for a Runtime Optional target | Corresponding empty Optional |

Do not rely on primitive null coercion through alternate creator or fallback paths; use boxed types for nullable values. Binding does not enforce required properties automatically: use creator checks or [Validation](/docs/validating) for required or non-null constraints.

An explicit null is not a request to reuse the field initializer. For a non-nullable primitive, do not send JSON null:

```java
Settings invalid = sjf.fromJson("{\"retries\":null}", Settings.class);
// BindingException for the primitive property
```

Use a boxed field if null is meaningful, and implement an application default in a constructor or setter when needed.

### Optional Types

Runtime Binding supports all [Optional types](/docs/modeling#optional). Values bind as their contents; explicit JSON/YAML null reads as an empty Optional (the outermost wrapper for nested types). Missing properties retain their initial values; missing creator arguments remain Java null. Empty wrappers follow `includeNulls` for object members, while array positions are preserved. Java Properties omits empty members and rejects empty array elements.

### Writing nulls

By default, null-valued object members are included. Configure Runtime Binding per `Sjf4j` instance:

```java
Sjf4j compact = Sjf4j.builder().includeNulls(false).build();
String json = compact.toJsonString(explicit);
// Null theme and timeout members are omitted; retries remains 3.
```

## Numeric Precision

By default, generic decimal and exponent literals are usually read as floating-point numbers. Enable `exactNumbers` to preserve them as `BigDecimal` when the target is `Object`, `Number` or an untyped container member.

```java
Sjf4j exact = Sjf4j.builder().exactNumbers(true).build();

Number value = exact.fromJson("0.123456789123456789", Number.class);
// BigDecimal("0.123456789123456789")

BigDecimal typed = sjf.fromJson("0.123456789123456789", BigDecimal.class);
```

Integral literals retain the backend's integral types. Explicit numeric target types such as `double`, `long` or `BigDecimal` are not changed by this setting. Choose an explicit `BigDecimal` target for known decimal fields; enable exact numbers when unknown or nested numeric values must retain their decimal precision.

## Polymorphic Binding

`@OneOf` selects a concrete subtype when reading polymorphic values. It supports discriminator-based and JSON-type selection. Declare it on a base type for all reads of that type, or on a field or creator parameter to select the subtype at that location.

### Discriminator key

Choose a subtype by a property in the current JSON object:

```java
@OneOf(discriminatorKey = "type", cases = {
    @OneOfCase(type = Login.class, when = {"login", "sign-in"}),
    @OneOfCase(type = Logout.class, when = "logout")
})
public abstract class Event {
    public String type;
}

public class Login extends Event {
    public String user;
}

public class Logout extends Event {
    public String reason;
}

Event event = sjf.fromJson("{\"type\":\"login\",\"user\":\"Alice\"}", Event.class);
// event is a Login
```

Each case can accept more than one discriminator value: both `login` and `sign-in` select `Login`. The discriminator is the JSON-facing member name, not necessarily a Java field name. The member need not appear first in the input. SJF4J does not automatically insert a discriminator on writes; model it as a readable property when round-trip binding needs it.

### Discriminator path

Use `discriminatorPath` when the discriminator is nested. The JSONPath is evaluated against the value being selected:

```java
public class Envelope {
    @OneOf(discriminatorPath = "$.meta.kind", cases = {
        @OneOfCase(type = Login.class, when = "login"),
        @OneOfCase(type = Logout.class, when = "logout")
    })
    public Event payload;
}

Envelope envelope = sjf.fromJson("""
        {
          "payload": {"meta": {"kind": "login"}, "user": "Alice"}
        }
        """, Envelope.class);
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

Declare the sibling discriminator as a readable property. It can appear before or after the polymorphic property. At most one PARENT OneOf field and discriminator key are supported per class; PARENT is not supported on creator arguments or creator-bound fields.

### JSON type

Omit the discriminator to select by `JsonType` (JSON shape). Each subtype must have a distinct shape:

```java
public class ValueHolder {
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

Key and path discriminators are mutually exclusive; path selection requires `CURRENT` scope. `ROOT` scope is not supported. A selected subtype must not declare another class-level OneOf or a direct PARENT OneOf property, but nested CURRENT OneOf properties (including collection elements) are supported.

### Unmatched values and restrictions

JSON-type selection distinguishes JSON shapes, not Java numeric widths: `Integer` and `Long` both represent JSON numbers and cannot be two distinct JSON-type cases. Choose discriminator-based selection when multiple candidates have the same object shape.

By default, missing or unrecognized discriminators and unmatched JSON types fail with `BindingException`. To treat unmatched input as absent, select `RETURN_NULL`:

```java
public class OptionalValue {
    @OneOf(onNoMatch = OneOf.OnNoMatch.RETURN_NULL, cases = {
        @OneOfCase(type = String.class),
        @OneOfCase(type = Integer.class)
    })
    public Object value;
}

OptionalValue result = sjf.fromJson(
        "{\"value\":true}", OptionalValue.class);
// result.value == null
```

An explicit JSON null is read as Java null without subtype selection. `RETURN_NULL` is a selection policy, not a way to suppress errors while binding a matched subtype.

On writes, the actual Java type determines the serialized properties. Read cases do not restrict which actual types can be written. For round trips, ensure the discriminator is present at the expected location. A path discriminator requires the corresponding nested data to be preserved by the model; a PARENT discriminator belongs to the containing object.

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

`valuePattern` takes precedence over `valueFormat` and is supported by codecs with pattern support. To choose a Runtime default format for every occurrence of a type without an explicit property format or pattern, configure the instance:

```java
Sjf4j timestamps = Sjf4j.builder()
        .valueFormat(Instant.class, "epochMillis")
        .build();

Instant time = timestamps.fromJson("0", Instant.class);
// Instant.EPOCH

String raw = timestamps.toJsonString(time); // 0
```

Define domain-specific values with `@NodeValue` on the value class or a custom `ValueCodec<V, R>`. Runtime codecs are registered during application startup. See [Value Codecs](/docs/value-codecs) for format selection and custom codec examples.

## Stream Binding

Each binding operation handles one structured document. Use streams to avoid an intermediate String or byte array when reading or writing files and network content.

```java
User loaded;
try (InputStream input = Files.newInputStream(Paths.get("user.json"))) {
    loaded = sjf.fromJson(input, User.class);
}

try (OutputStream output = Files.newOutputStream(Paths.get("user-copy.json"))) {
    sjf.toJson(output, loaded);
}
```

| Format | Runtime inputs | Runtime outputs |
| --- | --- | --- |
| JSON | String, byte[], Reader, InputStream | String, byte[], Writer, OutputStream |
| YAML | String, Reader | String, byte[], Writer |
| Properties | Properties | Properties |

Caller-supplied streams and readers/writers remain owned by the caller. Binding completes the document and flushes output as required by the backend; close resources yourself, for example with try-with-resources. Byte streams use UTF-8 unless the backend overrides the corresponding factory. JSON/YAML binding and I/O failures are reported as unchecked `BindingException`. File opening or closing by application code can still throw `IOException`.

### Selective Binding {#selective-binding}

Binding does not have to start at the root of a document. With [Streaming Navigation](/docs/navigating#selective-binding), SJF4J can bind a selected JSON or YAML subtree directly to a Java type, without deserializing the surrounding document.

This enables selective deserialization of large payloads without defining a Java model for the entire document.

For example, bind only `$.data.user` from a response to `User`:

```java
@CompiledNavigator(backend = Backend.JACKSON2)
interface PayloadNavigator {
    @GetByPath("$.data.user")
    User user(@Input String json);
}
```

```java
PayloadNavigator navigator = CompiledInstances.create(PayloadNavigator.class);
User user = navigator.user(
        "{\"status\":200,\"data\":{\"user\":{\"name\":\"Alice\",\"age\":30}}}");
```

Only the `User` model is needed; no Java properties or wrapper types are required for `status` or `data`.

### Wire Values

Use `WireValue` for a complete value that is already serialized. It keeps the payload opaque during binding, so SJF4J can write it without first materializing an OBNT node.

```java
public class Event {
    public String type;
    public WireValue payload;
}

Event event = new Event();
event.type = "user.created";
event.payload = new WireValue("{\"id\":123,\"name\":\"Alice\"}");

String json = sjf.toJsonString(event);
```

The payload is written as a value, not as an escaped string. For JSON, the result contains:

```json
{
  "type": "user.created",
  "payload": {"id": 123, "name": "Alice"}
}
```

`WireValue` accepts serialized text or UTF-8 bytes. It does not parse or validate the payload; callers must provide one complete, valid value for the target format. Byte arrays are retained without copying and must not be modified while in use.

`WireValue` can write opaque serialized values through backends that support raw-value output. Reading is currently supported only by Simple; unsupported backend operations fail explicitly.

### Binding errors

Invalid input syntax, incompatible JSON shapes and failures during object construction or streaming I/O are binding errors. Catch `BindingException` if the caller needs to report or handle a failed binding operation:

```java
try {
    sjf.fromJson("{\"age\":{}}", User.class);
} catch (BindingException e) {
    System.err.println(e.getMessage());
}
```

Binding exceptions can include path context when available. For business constraints, validate input separately instead of treating successful deserialization as validation.

## Backend Configuration {#configuration}

### Choosing a backend {#backends-and-streaming}

SJF4J's binding semantics are independent of the underlying JSON/YAML library. Backends supply streaming parsers and generators; SJF4J handles Java object binding.

See [Backends & Formats](/docs/backends) for supported libraries, selection rules, and the [complete backend integration guide](/docs/backends#adding-a-backend).

### Configure a runtime backend

Use `Sjf4j.builder().jsonProvider(...)` or `yamlProvider(...)` to configure the native parser and generator independently of SJF4J binding settings. `Sjf4j.builder(existing)` retains an existing instance's providers and settings while allowing selected changes. This does not modify `Sjf4j.global()`.

See [Backend Configuration](/docs/backends#backend-configuration) for provider factories and configuration examples.

## Binding Compatibility

**SJF4J has its own binding contract**, even when using a native library's streaming backend. It is **not a drop-in replacement** for Jackson Databind or other object mappers.

For existing models, SJF4J recognizes a limited set of third-party annotations:

| Annotation | Supported meaning |
| --- | --- |
| Jackson `@JsonProperty` | Primary property name |
| Jackson `@JsonAlias` | Additional input names |
| Jackson `@JsonCreator` | Constructor or static factory |
| Fastjson2 `@JSONField(name = ...)` | Primary property name |

Jackson 2 and Jackson 3 use the shared `com.fasterxml.jackson.annotation` package. For Fastjson2 aliases (`alternateNames`) and `@JSONCreator`, Runtime also recognizes the native annotation; use `@NodeProperty(aliases = ...)` and `@NodeCreator` for portable declarations. Prefer SJF4J annotations for new models; explicit SJF4J property names and aliases take precedence.

Other annotations (such as `@JsonIgnore`, `@JsonInclude`, `@JsonTypeInfo`), `ObjectMapper` modules, and custom Jackson serializers are not applied. Before replacing an existing mapper, check property names, null handling, polymorphism, value formats, and round-trip results.

## Compiled Binding

`@CompiledBinder` generates a Java implementation during annotation processing. See [Installation](/docs/installation) for setup.

### Define a binder

```java
@CompiledBinder
public interface UserBinder {
    @Read User read(String json);
    @Read User readBytes(byte[] json);
    @Read User readReader(Reader input);
    @Read User readStream(InputStream input);
    @Read List<User> readList(String json);

    @Write String write(User user);
    @Write byte[] writeBytes(User user);
    @Write void writeWriter(User user, Writer output);
    @Write void writeStream(User user, OutputStream output);
}
```

Every abstract binding method must declare exactly one of `@Read` and `@Write`.

| Operation | Method signature |
| --- | --- |
| Read | One input parameter; non-void return type |
| Write to text or bytes | One value parameter; returns `String` or `byte[]` |
| Write to a stream | Value first, `Writer` or `OutputStream` second; returns `void` |

Read inputs are `String`, `byte[]`, `Reader` or `InputStream`.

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

For JSON, add the desired `sjf4j-backend-*` module as a dependency. With a single optional JSON adapter, `Backend.AUTO` selects it at compile time; with none, it uses Simple. With multiple adapters, specify the backend or rely on the [default priority order](/docs/backends#backend-selection). For YAML, add `sjf4j-backend-snake` and use `@CompiledBinder(format = Format.YAML, backend = Backend.SNAKE)`. Java Properties is Runtime-only.

### Bind YAML

Declare a separate interface for another format:

```java
@CompiledBinder(format = Format.YAML)
public interface UserYaml {
    @Read User read(String yaml);
    @Write String write(User user);
}

UserYaml yamlBinder = CompiledInstances.create(UserYaml.class);
User user = yamlBinder.read("""
        name: Alice
        age: 30
        """);
String yaml = yamlBinder.write(user);
```

Use the same object annotations for Runtime and Compiled Binding. Invalid static declarations can be rejected during annotation processing. Generated methods may use Runtime support where needed; see [Compiled APIs](/docs/compiled#compilation-limits-and-fallback) for the general execution and extension rules.

### Type constraints and access {#compiled-type-constraints}

Method signatures may use concrete generic types, for example `@Read Page<User> readPage(String json);`. The binder interface itself cannot be generic; inherited abstract methods must resolve to concrete types. JAJO is not supported as a declared Compiled Binder read/write type; plain `JsonArray` is supported.

Generated code accesses selected properties and creators directly. They must be accessible to generated Java code; do not assume reflective Runtime access is available.

### Binding options {#compiled-binding-options}

Configure null handling on the binder interface:

```java
@CompiledBinder(includeNulls = false)
public interface CompactBinder {
    @Write String write(Settings settings);
}
```

The policy applies to object members, including Map entries and dynamic members, not root nulls or null array elements. `@Write` is a marker annotation; separate binder interfaces can define different policies.

Enable exact numeric reads on the binder interface:

```java
@CompiledBinder(exactNumbers = true)
public interface ExactBinder {
    @Read Object read(String json);
    @Read Map<String, Number> readMap(String json);
}
```

The compiled annotation controls all reads, including Runtime fallback, independently of an injected backend's node configuration. The default is `false` in both API styles. Exact decimal parsing may increase allocation and parsing cost.

### Custom value codecs {#compiled-value-codecs}

Compiled binders can declare codec fields directly on the interface or inherit them from a superinterface. These declarations are local; Runtime fallback uses Runtime registrations.

### Compiled OneOf support

The same models can be used in a compiled binder:

```java
@CompiledBinder
public interface EventBinder {
    @Read Event read(String json);
    @Read Envelope readEnvelope(String json);
    @Read Message readMessage(String json);
    @Read ValueHolder readValue(String json);
    @Write String write(Event event);
}

EventBinder events = CompiledInstances.create(EventBinder.class);
Event event = events.read("{\"type\":\"login\",\"user\":\"Alice\"}");
String json = events.write(event);
```

No backend-specific declarations are necessary. Invalid static declarations, such as duplicate discriminator values or incompatible candidate types, are compilation errors. Runtime support may be used for a polymorphic value or its containing object; see [Compiled APIs](/docs/compiled#compilation-limits-and-fallback) for extension scope and fallback.

### Configure a compiled backend {#configure-a-compiled-backend}

Pass a concrete, matching backend Binder to `CompiledInstances.create(type, backendBinder)` to customize native parser and generator settings. Compiled options such as `includeNulls` and `exactNumbers` remain fixed by the interface annotation. See the [Compiled backend configuration example](/docs/backends#configure-a-compiled-backend).

## Performance

Compiled Binding generates specialized Java code to reduce runtime metadata lookup and generic dispatch. Performance depends on the backend, object model, and workload.

See the measurements and methodology in [Binding on the JVM](/docs/benchmarks#data-binding-on-the-jvm) and [Binding on GraalVM Native Image](/docs/benchmarks#binding-on-graalvm-native-image).

**API Reference (latest release):** [Sjf4j](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/Sjf4j.html) · [@CompiledBinder](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/binding/CompiledBinder.html) · [WireValue](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/binding/WireValue.html) · [ValueCodec](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/value/ValueCodec.html)
