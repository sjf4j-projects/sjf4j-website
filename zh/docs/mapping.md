---
title: "对象映射"
description: "通过 Runtime API 或生成的 CompiledMapper 实现转换 Java 对象图。"
translationSourceSha: "a76c6eb5871260651f1d74c0dc30cc186b701c47"
---

# 对象映射 {#object-mapping}

SJF4J 支持 POJO、Record、Map、集合和 JSON 风格节点之间的映射，无须序列化。动态转换使用 **Runtime Mapping**，基于声明类型的映射使用 **Compiled Mapping**。

## Runtime Mapping {#runtime-mapping}

使用 `Sjf4j.convert()` 将值转换为目标类型：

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

使用 `TypeReference<T>` 保留泛型类型信息。兼容的值可能直接复用引用。需要递归复制受支持的结构时，使用 `deepConvert()`：

```java
User copy = sjf.deepConvert(user, User.class);
```

Runtime 转换遵循 [OBNT 模型](/docs/modeling)。

### Optional Types {#optional-types}

Runtime Mapping 根据目标声明类型对 [Optional](/docs/modeling#optional) 进行包装、解包或内部类型转换。四种 JDK Optional 类型均受支持。

```java
sjf.convert(OptionalInt.of(18), Integer.class); // 18
sjf.convert(18, OptionalInt.class);              // OptionalInt[18]
sjf.convert(null, OptionalInt.class);            // OptionalInt.empty

List<Optional<Long>> values = sjf.convert(
        Arrays.asList(1, null, 3),
        new TypeReference<List<Optional<Long>>>() {});
// [Optional[1], Optional.empty, Optional[3]]
```

普通目标类型接收解包后的值，空包装映射为 null；Optional 目标将显式 null 映射为 empty。声明为 `Object` 的目标保留原始 Java 表示。兼容的无泛型目标可能直接复用原包装。`TypeReference` 可保留嵌套包装、容器及泛型数组的内容类型。缺失的源属性不会像显式 null 那样覆盖初始化值。

## Compiled Mapping {#compiled-mapping}

`@CompiledMapper` 在注解处理阶段生成 Java 实现。启用代码生成参阅 [Installation](/docs/installation)。

### 自动映射与显式映射 {#automatic-and-explicit-mappings}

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

同名属性自动映射。使用 `@Mapping` 覆盖属性映射或忽略属性。未映射的可变属性保留初始值。

Compiled Mapping 使用可访问的 Java 属性（public 字段、Getter、Setter 和 Record 访问器），不使用 Runtime Binding 或反射访问私有字段。创建映射的所有源参数均为 null 时，返回 `null`。

## 结构化映射 {#structural-mapping}

Compiled Mapper 支持普通 Java 对象和 JSON 风格结构之间的映射：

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

| 目标类型 | 行为 |
| --- | --- |
| POJO / Record | 映射属性或构造器参数，包括嵌套模型 |
| 类型化 List / Set / 数组 | 将元素转换为声明的目标类型 |
| 类型化 Map | 按需转换键和值；对象投影使用 String 键 |
| JsonObject / JsonArray / JAJO | 浅层投影，直接共享子元素 |
| JOJO | 映射声明属性，将未消费的对象成员保留为浅层动态成员 |

默认直接复用兼容值的引用，包括嵌套对象和容器。没有显式属性规则的兼容单源 POJO 映射也可能返回原对象。Compiled Mapping 不是深复制 API。

参数化目标类型可以指定成员类型转换。原始集合或 Map 类型的成员类型为 Object。

## 路径映射 {#path-mapping}

### 源路径 {#source-paths}

通过 JSONPath 或 JSON Pointer 读取嵌套属性、Map 条目和数组元素：

```java
@CompiledMapper
interface PathReader {
    @Mapping(target = "city", source = "$.address.city")
    UserDto toDto(User user);

    @Mapping(target = "city", source = "/address/city")
    UserDto fromJson(JsonObject source);
}
```

普通名称表示单个属性或键。不带路径前缀的 `address.city` 是一个字面名称，而非嵌套路径。

### 目标路径 {#target-paths}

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

| 注解 | 目标父节点缺失时的行为 |
| --- | --- |
| `@Mapping` | 报错，中间父节点必须存在 |
| `@EnsureMapping` | 创建缺失的中间父节点 |
| `@MappingIfParentPresent` | 最终父节点缺失时跳过写入，更前面的路径仍采用严格规则 |

Ensure Mapping 不支持基于索引的目标路径段。目标路径写入要求目标可变。

## 多源映射 {#multiple-sources}

一个 Mapper 方法可以组合多个源对象：

```java
record UserSummary(String name, String city) {}

@CompiledMapper
interface SummaryMapper {
    @Mapping(target = "city", source = "address:city")
    UserSummary summarize(User user, Address address);
}
```

未限定的源名称从第一个源参数读取。使用 `parameter:property` 或 `user:$.address.city` 这样的限定路径显式指定源参数。

## 计算映射 {#computed-mapping}

根据一个或多个源值计算属性，也可以显式设置默认值：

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

使用表达式形式的 Lambda 字符串，或通过 `this::method` 引用 default/static 辅助方法。省略 `sources` 时，以参数名作为源属性名。计算也支持路径和多个源参数。

注解处理器生成 Java 表达式或直接方法调用，不创建运行期 Lambda 对象。

## 自定义转换器 {#custom-converters}

嵌套属性和类型化容器成员可以自动选择兼容的 Mapper 方法。通过 importing 引入其他 Compiled Mapper 接口可以复用其方法：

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

可直接赋值的值优先。否则，先按顺序尝试显式列出的 `converters`，再进行兼容 Mapper 自动查找和内置转换。不兼容的候选方法会被跳过；无法解析的引用或存在歧义的自动选择会在编译期报错。

生成代码直接调用导入的 Mapper。与 `compute` 不同，converter 优先级配置不会强制转换可直接赋值的值。

## 目标构造 {#target-construction}

可变目标可以使用 public 无参构造器。Record 和具有唯一 public 构造器的类使用构造器参数。对于接口或抽象类型目标，使用 `@MappingCreator` 指定实现类或工厂：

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

实现类规则映射选定的具体类型。工厂必须无参，并返回具体的可变目标。构造规则可以在接口层共享，匹配的方法级规则优先。必需的构造器参数不能忽略。

## 类型转换 {#type-conversion}

### 已知类型 {#known-types}

Compiled Mapping 使用严格的数值转换，检查范围和精度。Enum 之间按常量名称精确匹配；除非选择了自定义转换器，否则源枚举的每个常量必须存在对应的目标常量。Enum 转 String 使用 `name()`，String 转 Enum 使用区分大小写的 `valueOf()`。

### 动态类型值 {#raw-values}

源值类型在编译期未知时（例如 Map 中声明为 Object 的值），使用 `RawPolicy`：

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

| age 源值 | STRICT（默认） | CAST | LENIENT |
| --- | --- | --- | --- |
| Integer 30 | 30 | 30 | 30 |
| Long 30L | 30 | 报错 | 30 |
| String "30" | 报错 | 报错 | 30 |

CAST 使用 Java 强制类型转换和拆箱，不检查泛型容器内部成员。STRICT 使用受检查的转换。LENIENT 还允许受支持的标量宽松转换，例如数字字符串。策略作用于动态值转换点，不改变静态已知类型和显式转换器的行为。

### 自定义 Value Codec {#custom-value-codecs}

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

在 Mapper 接口中声明自定义 ValueCodec 和 ExternalNode 字段。对于支持 Direct 路径的 Codec，生成代码直接调用，无须 Runtime 注册；null 值不经过 Codec。参阅 [Value Codecs](/docs/value-codecs) 和 [Compiled 扩展作用域](/docs/compiled#extension-scope)。

## 多态映射 {#polymorphic-mapping}

在目标类型上声明 `@OneOf`，选择具体子类型：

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

Mapper 根据源判别字段选择子类型并映射其属性。没有判别字段时，也支持兼容场景下基于形状的分派。默认匹配失败时报错；配置 `onNoMatch = OneOf.OnNoMatch.RETURN_NULL` 则返回 null。

Compiled Mapping 支持创建映射中的类型级 OneOf，要求 scope 为 CURRENT 且 discriminatorPath 为空。

## 更新对象 {#updating-objects}

返回 void 的方法根据后续源参数原地更新第一个目标参数：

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

### Null 处理 {#null-handling}

| NullValuePolicy | 行为 |
| --- | --- |
| `SET_TO_NULL`（默认） | 将 null 赋给可空目标属性 |
| `IGNORE` | 跳过 null 赋值，保留原值或初始值 |

IGNORE 也适用于可变目标的创建映射，但不适用于 Record 或构造器目标。缺失的源属性与显式 null 不同。所有源参数均为 null 时，不执行更新。

### 容器更新 {#container-updates}

数组风格和对象风格的容器支持原地更新：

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

| ArrayPolicy | 目标 [1, 2, 3] 与源 [4, 5] 的更新结果 |
| --- | --- |
| `SET`（默认） | [4, 5, 3] |
| `ADD` | [1, 2, 3, 4, 5] |

SET 覆盖对应下标的元素，并追加多余的源元素，不截断目标。Set 支持 ADD，不支持 SET。Java 数组仅支持不超出边界的 SET。

| ObjectPolicy | 行为 |
| --- | --- |
| `PUT`（默认） | 新增或覆盖源条目 |
| `PUT_IF_ABSENT` | 仅写入缺失或值为 null 的键 |
| `PUT_IF_PRESENT` | 仅写入已存在且值非 null 的键 |

条件 PUT 策略要求目标为 Map。源中不存在的条目保持不变。

方法级策略也适用于嵌套容器更新；通过 `@Mapping(array = ...)` 或 `@Mapping(object = ...)` 可以为单个属性配置策略。

## 框架集成 {#framework-integration}

通过 SJF4J 的 Spring 集成可以直接注入 Compiled Mapper。Mapper 也可以实现 Spring 的 `Converter<S, T>` 接口：

```java
@CompiledMapper
interface UserConverter extends Converter<User, UserDto> {
    @Override
    UserDto convert(User user);
}
```

参阅 [Spring Integration](/docs/spring-integration#spring-converter)。

## 性能 {#performance}

常规 POJO 映射场景下，`@CompiledMapper` 的性能通常与 MapStruct 相当，同时支持 Java 与 JSON 风格结构混合映射。直接赋值、生成的转换代码和 Runtime 转换具有不同的开销。

性能数据参阅 [Object Mapping Benchmarks](/docs/benchmarks#object-mapping) 和[完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/mapping-benchmark.md)。这些测试衡量对象映射，不包括 JSON 数据绑定或 JDBC 映射。

**API 参考（最新发布版本）：** [Sjf4j](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/Sjf4j.html) · [@CompiledMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/CompiledMapper.html) · [@Mapping](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/Mapping.html) · [@MappingOptions](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/MappingOptions.html)
