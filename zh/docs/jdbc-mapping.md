---
title: "JDBC 结果映射"
description: "使用 CompiledJdbcMapper 将 JDBC ResultSet 直接映射为 Java 对象。"
translationSourceSha: "2fa97d45d31a53bcd7f699b86d9af0139227fa7e"
---

# JDBC 结果映射 {#jdbc-result-mapping}

`@CompiledJdbcMapper` 在编译期生成 JDBC 到 Java 对象的直接映射代码。列表映射和 Prepared Row Mapping 只解析一次列索引，并尽可能使用 JDBC 的类型化 Getter。

它只负责结果行映射，不负责 SQL 执行、连接管理或事务处理。Java 对象之间的映射参阅 [Object Mapping](/docs/mapping)，启用注解处理器参阅 [Installation](/docs/installation)。

## 单行和多行映射 {#single-and-multiple-rows}

定义 Java 模型和 Mapper 方法：

```java
class User {
    public String userName;
    public int age;
}

@CompiledJdbcMapper
interface UserJdbcMapper {
    User user(ResultSet rs);
    List<User> users(ResultSet rs);

    @JdbcMappingOptions(singleResult = SingleResultPolicy.FIRST)
    User first(ResultSet rs);
}

UserJdbcMapper mapper = CompiledInstances.create(UserJdbcMapper.class);

try (Statement statement = connection.createStatement();
     ResultSet rs = statement.executeQuery(
             "SELECT user_name, age FROM users")) {
    List<User> users = mapper.users(rs);
}
```

| 方法 | 行为 |
| --- | --- |
| `user(rs)` | 返回一个对象；无结果时返回 `null`；存在多行时失败 |
| `users(rs)` | 将所有结果行映射为列表；无结果时返回空列表 |
| `first(rs)` | 返回第一个对象；无结果时返回 `null` |

调用时 ResultSet 必须位于第一行之前。这些方法会推进游标，但不会关闭 ResultSet。

## Prepared Row Mapping {#prepared-row-mapping}

如果需要自行控制游标遍历，声明一个接收 ResultSetMetaData 的方法来准备行映射器：

```java
@CompiledJdbcMapper
interface UserRowMapper {
    JdbcRowMapper<User> prepare(ResultSetMetaData metadata);
}

UserRowMapper mapper = CompiledInstances.create(UserRowMapper.class);
JdbcRowMapper<User> rowMapper = mapper.prepare(rs.getMetaData());

while (rs.next()) {
    User user = rowMapper.map(rs);
    // Process the current row
}
```

列解析只在 `prepare()` 时执行一次。Prepared Row Mapper 只保存列布局，不持有 ResultSet。它仅映射当前行，不推进或关闭游标，可在列布局相同的结果集之间复用。列表映射使用相同的 Prepared Row Mapping 执行路径。

## 目标类型 {#target-types}

JDBC Mapping 支持可变 POJO、Record、单构造器类、Map 和 JOJO。

```java
record UserRecord(String userName, int age) {}

class UserJojo extends JsonObject {
    public String userName;
    public int age;
}

@CompiledJdbcMapper
interface UserViews {
    List<UserRecord> records(ResultSet rs);
    List<Map<String, Object>> maps(ResultSet rs);
    List<UserJojo> jojos(ResultSet rs);
}
```

Record 和单构造器类通过构造器参数创建对象。Map 保留原始列标签和 JDBC 值。JOJO 映射声明属性，同时将未消费的列保留为动态成员。动态成员和 Map 遇到重复列标签时，以最后一列的值为准。

使用 `@MappingCreator` 可以指定实现类或自定义工厂。JDBC Mapping 不会自动构造嵌套对象图，也不支持更新已有对象。

## 推荐使用 JOJO {#recommended-jojo}

**对于大多数 JDBC 查询结果，我们推荐使用 JOJO。**

JOJO 将强类型 Java 属性与动态成员结合起来。你可以声明业务依赖的字段，同时将未消费的查询列保留为动态成员。

```java
class UserRow extends JsonObject {
    public long id;
    public String userName;
}

@CompiledJdbcMapper
interface UserMapper {
    List<UserRow> users(ResultSet rs);
}

UserRow user = users.get(0);
long id = user.id;                       // Typed property
String email = user.getString("email");  // Dynamic member
```

它兼具 POJO 的类型安全性和 Map 的灵活性，特别适合结构持续演进的查询结果。严格定义的数据契约可以使用 POJO 或 Record，完全动态的结构则可以使用 Map。 关于 JOJO 的结构与行为，更多说明请参阅 [Modeling：Object Nodes](/zh/docs/modeling#object-nodes)。


## 列映射 {#column-mapping}

### 自动匹配 {#automatic-matching}

默认情况下，`user_name` 自动匹配 `userName`。使用 `@JdbcMappingOptions(columnNaming = ...)` 可以调整匹配策略。

| ColumnNamingPolicy | 匹配顺序 |
| --- | --- |
| `EXACT` | 完全匹配 |
| `INSENSITIVE` | 完全匹配，再忽略大小写 |
| `INSENSITIVE_SNAKE`（默认） | 完全匹配、忽略大小写，再按 snake_case 匹配 |

同一匹配层级存在歧义时会明确报错。

### 显式映射与列投影 {#explicit-mappings-and-projection}

```java
@CompiledJdbcMapper
interface CustomUserMapper {
    @Mapping(target = "userName", source = "full_name")
    List<User> renamed(ResultSet rs);

    @Mapping(target = "age", ignore = true)
    List<User> names(ResultSet rs);

    @JdbcMappingOptions(columnProjection = ColumnProjectionPolicy.PRESENT_ONLY)
    List<User> partial(ResultSet rs);
}
```

显式映射优先于自动匹配，也支持 SQL 列别名。默认的 `REQUIRE_ALL` 要求所有被映射的属性都有对应列；`PRESENT_ONLY` 让缺失的可变属性保留初始值。必需的构造器参数不能忽略。

对于 `$.profile.name` 这样的嵌套目标属性，必须显式指定一个普通源列，且所有中间目标对象必须已经存在。

## NULL 处理与计算映射 {#null-handling-and-computed-values}

SQL NULL 对于 Java 引用类型映射为 `null`，对于基本类型则抛出 `BindingException`。

使用 `@Mapping.compute` 可以设置默认值，也可以根据一个或多个列计算属性：

```java
@CompiledJdbcMapper
interface DefaultUserMapper {
    @Mapping(target = "age", sources = "age",
             compute = "this::ageOrDefault")
    List<User> users(ResultSet rs);

    default int ageOrDefault(Integer age) {
        return age == null ? 0 : age;
    }
}
```

生成代码直接调用 default 方法。使用包装类型参数接收 SQL NULL，基本类型目标则要求方法返回基本类型。JDBC compute 支持规定的 JDBC 输入类型和 default 方法引用。

## 自定义 ValueCodec {#custom-value-codecs}

在 Mapper 接口声明 `ValueCodec<V, R>` 字段，即可将列值转换为业务类型：

```java
record UserId(long value) {}
record Account(UserId id) {}

@CompiledJdbcMapper
interface AccountMapper {
    ValueCodec<UserId, Long> USER_ID = new ValueCodec.SimpleValueCodec<>(
            UserId.class, Long.class, UserId::value, UserId::new);

    List<Account> accounts(ResultSet rs);
}
```

对于支持 Direct 路径的 Codec，生成代码直接读取声明的原始类型并调用 Codec，无须 Runtime 注册。SQL NULL 不经过 Codec。参阅 [Value Codecs](/docs/value-codecs) 和 [Compiled 扩展作用域](/docs/compiled#extension-scope)。

无效的映射定义尽可能在编译期报错。缺失的必需列或存在歧义的列在解析实际列布局时报错。驱动转换错误和 SQL 异常可能在运行时发生。

## 框架集成 {#framework-integration}

直接在 Spring JDBC 中使用生成的 Mapper：

```java
List<User> users = jdbcTemplate.query(
        "SELECT user_name, age FROM users", mapper::users);
```

Spring 负责查询执行和资源管理，SJF4J 负责结果映射。使用 `sjf4j-spring` 或 Spring Boot Starter 时，可以通过 `@Autowired` 注入 Mapper 接口。参阅 [Spring Integration](/docs/spring-integration#spring-jdbc)。普通 JDBC 不依赖 Spring。

## 性能 {#performance}

生成代码避免逐行解析列和反射式属性赋值。Spring JDBC、MyBatis 和 SJF4J 的性能对比参阅 [JDBC Result Mapping Benchmarks](/docs/benchmarks#jdbc-result-mapping) 和[完整基准报告](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/jdbc-mapping-benchmark.md)。

测试覆盖 ResultSet 遍历和对象实例化，不包含 SQL 执行或网络 I/O。

**API 参考（最新发布版本）：** [@CompiledJdbcMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/jdbc/CompiledJdbcMapper.html) · [JdbcRowMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/mapping/JdbcRowMapper.html) · [@JdbcMappingOptions](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/jdbc/JdbcMappingOptions.html)
