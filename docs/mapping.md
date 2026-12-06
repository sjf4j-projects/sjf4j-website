---
title: "Object Mapping"
description: "Convert Java object graphs with Runtime APIs or generated CompiledMapper implementations."
---

# Object Mapping

SJF4J maps between POJOs, records, Maps, collections, and JSON-oriented nodes without serializing them. Use **Runtime Mapping** for dynamic conversion or **Compiled Mapping** for mappings based on declared Java types.

## Runtime Mapping

`Sjf4j.convert()` converts a value to a target type:

```java
Sjf4j sjf = new Sjf4j();

Map<String, Object> data = new HashMap<>();
data.put("name", "Alice");
data.put("age", 30);

UserDto dto = sjf.convert(data, UserDto.class);

List<Map<String, Object>> rows = Collections.singletonList(data);
List<UserDto> users = sjf.convert(
        rows, new TypeReference<List<UserDto>>() {});
```

Use `TypeReference<T>` to retain generic type information. Compatible values may be reused by reference. Use `deepConvert()` to recursively copy supported structures:

```java
User copy = sjf.deepConvert(user, User.class);
```

Runtime conversion follows the [OBNT model](/docs/modeling).

### Optional Types

Runtime Mapping wraps, unwraps, and converts [Optional](/docs/modeling#optional) contents according to the declared target type. All four JDK Optional types are supported.

```java
sjf.convert(OptionalInt.of(18), Integer.class); // 18
sjf.convert(18, OptionalInt.class);              // OptionalInt[18]
sjf.convert(null, OptionalInt.class);            // OptionalInt.empty

List<Optional<Long>> values = sjf.convert(
        Arrays.asList(1, null, 3),
        new TypeReference<List<Optional<Long>>>() {});
// [Optional[1], Optional.empty, Optional[3]]
```

Ordinary typed targets receive the unwrapped value, with empty wrappers mapping to null; Optional targets map explicit null to empty. An `Object` target preserves the original Java representation. Compatible non-generic targets may reuse the original wrapper. Use `TypeReference` to retain content types in nested wrappers, containers and generic arrays. Missing source properties do not overwrite initialized values as explicit null would.

## Compiled Mapping

`@CompiledMapper` generates Java implementations during annotation processing. See [Installation](/docs/installation) to enable code generation.

### Automatic and explicit mappings

```java
class User {
    public String name;
    public int age;
    public Address address;
}

class Address {
    public String city;
}

class UserDto {
    public String name;
    public int age;
    public String displayName;
    public String city;

    public UserDto() {}
}

@CompiledMapper
interface UserMapper {
    UserDto toDto(User user);

    @Mapping(target = "displayName", source = "name")
    @Mapping(target = "age", ignore = true)
    UserDto toView(User user);
}

UserMapper mapper = CompiledInstances.create(UserMapper.class);
UserDto dto = mapper.toDto(user);
```

Properties with the same name are mapped automatically. Use `@Mapping` to override a property or skip it. Unmapped mutable properties retain their initial values.

Compiled Mapping uses accessible Java properties (public fields, getters, setters and record accessors), not Runtime binding or reflective access to private fields. All-null source arguments produce `null` for create methods.

## Structural Mapping

Compiled Mapper works across ordinary Java objects and JSON-oriented structures:

```java
record UserRecord(String name, int age) {}
record AddressDto(String city) {}
record UserProfile(String name, AddressDto address) {}

@CompiledMapper
interface StructuralMapper {
    UserRecord toRecord(User user);
    UserProfile toProfile(User user);
    UserDto fromMap(Map<String, Object> source);
    UserDto fromJson(JsonObject source);

    Map<String, Object> toMap(User source);
    JsonObject toJson(User source);

    List<UserDto> toDtos(List<User> source);
    Map<String, List<UserDto>> toGroups(Map<String, List<User>> source);
    long[] toLongs(int[] source);
    JsonArray toJsonArray(List<User> source);
}
```

| Target | Behavior |
| --- | --- |
| POJO / Record | Maps properties or constructor arguments, including nested models |
| Typed List / Set / array | Converts elements to the declared target type |
| Typed Map | Converts keys and values as required; object projections use String keys |
| JsonObject / JsonArray / JAJO | Shallow projection; copied children are shared as-is |
| JOJO | Maps declared properties and preserves unconsumed object members as shallow dynamic extras |

Compatible values are reused by reference by default, including nested objects and containers. A compatible single-source POJO mapping without explicit property rules can also return the original object. Compiled Mapping is not a deep-copy API.

Parameterized targets request typed member conversion. Raw collection or Map targets have Object members.

## Path Mapping

### Source paths

Read nested properties, Map entries and array elements using JSONPath or JSON Pointer:

```java
@CompiledMapper
interface PathReader {
    @Mapping(target = "city", source = "$.address.city")
    UserDto toDto(User user);

    @Mapping(target = "city", source = "/address/city")
    UserDto fromJson(JsonObject source);
}
```

A plain name identifies a single property or key; `address.city` without a path prefix is a literal name, not a nested path.

### Target paths

```java
class Profile {
    public String city;

    public Profile() {}
}

class ProfileView {
    public Profile profile;

    public ProfileView() {}
}

@CompiledMapper
interface PathWriter {
    @Mapping(target = "$.profile.city", source = "city")
    void put(ProfileView target, Address source);

    @EnsureMapping(target = "$.profile.city", source = "city")
    ProfileView create(Address source);

    @MappingIfParentPresent(target = "/profile/city", source = "city")
    void putIfPresent(ProfileView target, Address source);
}
```

| Annotation | Missing target parent |
| --- | --- |
| `@Mapping` | Fails; intermediate parents must exist |
| `@EnsureMapping` | Creates missing intermediate parents |
| `@MappingIfParentPresent` | Skips the write if the final parent is missing; earlier parents remain strict |

Ensure mappings do not support index-based target segments. Target-path writes require mutable targets.

## Multiple Sources

A mapper method can combine several source objects:

```java
record UserSummary(String name, String city) {}

@CompiledMapper
interface SummaryMapper {
    @Mapping(target = "city", source = "address:city")
    UserSummary summarize(User user, Address address);
}
```

Unqualified source names resolve against the first source parameter. Use `parameter:property` or a qualified path such as `user:$.address.city` to select a source explicitly.

## Computed Mapping

Compute a property from one or more source values, or apply an explicit default:

```java
record Person(String first, String last, Integer age) {}
record PersonView(String fullName, int age) {}

@CompiledMapper
interface PersonMapper {
    @Mapping(target = "fullName", sources = {"first", "last"},
             compute = "(a, b) -> a + \" \" + b")
    @Mapping(target = "age", sources = "age",
             compute = "this::ageOrDefault")
    PersonView toView(Person person);

    default int ageOrDefault(Integer age) {
        return age == null ? 0 : age;
    }
}
```

Use an expression-bodied lambda-like string or a `this::method` reference to a default/static helper. When `sources` is omitted, parameter names identify the source properties. Computations can also use paths and multiple source parameters.

The processor emits Java expressions or direct method calls, not runtime lambda objects.

## Custom Converters

Compatible mapper methods can be selected automatically for nested properties and typed container members. Import other compiled mapper interfaces to reuse their methods:

```java
@CompiledMapper
interface AddressMapper {
    AddressDto toDto(Address address);
}

@CompiledMapper(importing = AddressMapper.class)
interface ProfileMapper {
    UserProfile toProfile(User user);
}

@CompiledMapper(importing = AddressMapper.class)
interface NormalizedProfileMapper {
    @MappingOptions(converters = "this::normalized")
    UserProfile normalizedProfile(User user);

    default AddressDto normalized(Address address) {
        return address == null ? null
                : new AddressDto(address.city == null ? null : address.city.trim());
    }
}
```

Assignable values take precedence. Otherwise, explicitly listed `converters` are tried in order, followed by automatic compatible mapper lookup and built-in conversions. Incompatible candidates are skipped; unresolved references or ambiguous automatic selections are compile-time errors.

Imported mappers are called directly. Unlike `compute`, converter preferences do not force transformation of already-assignable values.

## Target Construction

Mutable targets can use a public no-args constructor. Records and classes with a unique public constructor use constructor arguments. For interface or abstract targets, select an implementation or factory with `@MappingCreator`:

```java
interface View {}

class ViewImpl implements View {
    public String name;

    public ViewImpl() {}
}

@CompiledMapper
interface ViewMapper {
    @MappingCreator(targetType = View.class, implementation = ViewImpl.class)
    View toView(User user);

    @MappingCreator(targetType = View.class, creator = "this::newView")
    View fromFactory(User user);

    default ViewImpl newView() {
        return new ViewImpl();
    }
}
```

An implementation rule maps the selected concrete type. A factory must return a mutable concrete target and accept no arguments. Creator rules can be shared at interface level; matching method-level rules take precedence. Required constructor arguments cannot be ignored.

## Type Conversion

### Known types

Compiled Mapping uses strict numeric conversion with range and precision checks. Enum-to-enum conversion matches exact constant names; every source constant must have a target counterpart unless a custom converter is selected. Enum-to-String uses `name()`; String-to-enum uses case-sensitive `valueOf()`.

### Raw values

Use `RawPolicy` when a source value has an unknown type at compile time, such as an Object-valued Map entry:

```java
record AgeView(Integer age) {}

@CompiledMapper
interface RawMapper {
    AgeView strict(Map<String, Object> source);

    @MappingOptions(raws = RawPolicy.CAST)
    AgeView cast(Map<String, Object> source);

    @MappingOptions(raws = RawPolicy.LENIENT)
    AgeView lenient(Map<String, Object> source);
}
```

| Source value for age | STRICT (default) | CAST | LENIENT |
| --- | --- | --- | --- |
| Integer 30 | 30 | 30 | 30 |
| Long 30L | 30 | Error | 30 |
| String "30" | Error | Error | 30 |

CAST uses Java casts and unboxing; generic container casts do not inspect members. STRICT uses checked conversions. LENIENT also allows supported scalar coercions, such as numeric strings. These policies apply at raw conversion points, not to statically known types or explicit converters.

### Custom Value Codecs

```java
record UserId(long value) {}
record IdSource(Long id) {}
record IdView(UserId id) {}

@CompiledMapper
interface IdMapper {
    ValueCodec<UserId, Long> USER_ID = new ValueCodec.SimpleValueCodec<>(
            UserId.class, Long.class, UserId::value, UserId::new);

    IdView toView(IdSource source);
}
```

Declare custom ValueCodec and ExternalNode fields on the mapper interface. Supported direct codecs are called without Runtime registration; null values bypass the codec. See [Value Codecs](/docs/value-codecs) and [Compiled extension scope](/docs/compiled#extension-scope).

## Polymorphic Mapping

Use a type-level `@OneOf` on a target to select a concrete subtype:

```java
@OneOf(discriminatorKey = "type", cases = {
        @OneOfCase(type = Cat.class, when = "cat"),
        @OneOfCase(type = Dog.class, when = "dog")
})
interface Animal {}

record Cat(String name, int lives) implements Animal {}
record Dog(String name, boolean goodDog) implements Animal {}

@CompiledMapper
interface AnimalMapper {
    Animal toAnimal(Map<String, Object> source);
    List<Animal> toAnimals(List<Map<String, Object>> source);
}
```

The mapper selects a subtype using the source discriminator and maps its properties. Shape-based dispatch without a discriminator key is also supported for compatible cases. By default, an unmatched value fails; `onNoMatch = OneOf.OnNoMatch.RETURN_NULL` returns null instead.

Compiled Mapping supports type-level OneOf for create mappings with CURRENT scope and an empty discriminatorPath.

## Updating Objects

A void method updates its first argument in place from the remaining arguments:

```java
@CompiledMapper
interface UserUpdater {
    void update(UserDto target, User source);

    @MappingOptions(nulls = NullValuePolicy.IGNORE)
    void patch(UserDto target, User source);
}

UserUpdater updater = CompiledInstances.create(UserUpdater.class);
updater.patch(dto, user);
```

### Null handling

| NullValuePolicy | Behavior |
| --- | --- |
| `SET_TO_NULL` (default) | Assigns null to nullable target properties |
| `IGNORE` | Skips null assignments, preserving existing values or defaults |

IGNORE also applies to mutable create targets, but not record or constructor targets. Missing source properties are distinct from explicit null values. If every source argument is null, an update does nothing.

### Container updates

Array-like and object-like containers can be updated in place:

```java
@CompiledMapper
interface ContainerUpdater {
    void set(List<Integer> target, List<Integer> source);

    @MappingOptions(arrays = ArrayPolicy.ADD)
    void add(List<Integer> target, List<Integer> source);

    @MappingOptions(objects = ObjectPolicy.PUT_IF_ABSENT)
    void fill(Map<String, String> target, Map<String, String> source);
}
```

| ArrayPolicy | Result for target [1, 2, 3] and source [4, 5] |
| --- | --- |
| `SET` (default) | [4, 5, 3] |
| `ADD` | [1, 2, 3, 4, 5] |

SET overwrites indexed elements and appends any remaining source elements; it does not truncate. Sets support ADD, not SET. Java arrays support only bounded SET.

| ObjectPolicy | Behavior |
| --- | --- |
| `PUT` (default) | Adds or overwrites source entries |
| `PUT_IF_ABSENT` | Writes only missing or null-valued keys |
| `PUT_IF_PRESENT` | Writes only existing non-null-valued keys |

Conditional PUT policies require Map targets. Entries absent from the source remain unchanged.

These method-level policies also apply to nested container updates; use `@Mapping(array = ...)` or `@Mapping(object = ...)` for a specific property.

## Framework Integration

Compiled mappers can be injected directly with SJF4J's Spring integration. A mapper can also implement Spring's `Converter<S, T>`:

```java
@CompiledMapper
interface UserConverter extends Converter<User, UserDto> {
    @Override
    UserDto convert(User user);
}
```

See [Spring Integration](/docs/spring-integration#spring-converter).

## Performance

`@CompiledMapper` is generally competitive with MapStruct for ordinary POJO mapping while supporting mixed Java/JSON-oriented structures. Direct assignments, generated conversions and runtime adaptations have different costs.

See [Object Mapping benchmarks](/docs/benchmarks#object-mapping) and the [full benchmark report](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/mapping-benchmark.md). These tests measure object mapping, not JSON binding or JDBC.

**API Reference (latest release):** [Sjf4j](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/Sjf4j.html) · [@CompiledMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/CompiledMapper.html) · [@Mapping](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/Mapping.html) · [@MappingOptions](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/MappingOptions.html)
