---
title: "JDBC Result Mapping"
description: "Map JDBC ResultSet rows to Java objects with generated CompiledJdbcMapper implementations."
---

# JDBC Result Mapping

`@CompiledJdbcMapper` generates direct JDBC-to-Java mapping code at compile time. It resolves column indexes once for list and prepared mappings and uses typed JDBC getters where supported.

It handles row mapping, not SQL execution, connections, or transactions. For Java-to-Java mapping, see [Object Mapping](/docs/mapping). Enable annotation processing as described in [Installation](/docs/installation).

## Single and Multiple Rows

Define a Java model and declare mapper methods:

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

| Method | Behavior |
| --- | --- |
| `user(rs)` | Returns one object, `null` if empty, and fails on multiple rows |
| `users(rs)` | Returns all rows as a list, empty if no rows |
| `first(rs)` | Returns the first object or `null` if empty |

Pass a ResultSet positioned before its first row. These methods advance the cursor but never close it.

## Prepared Row Mapping

Declare a method accepting ResultSetMetaData to prepare a mapper for an existing cursor loop:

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

Column resolution happens once in `prepare()`. The prepared mapper retains only the column layout, not the ResultSet. It maps the current row without advancing or closing the cursor and can be reused with the same column layout. List mapping uses the same prepared row execution path.

## Target Types

JDBC mapping supports mutable POJOs, records, single-constructor classes, Maps, and JOJOs.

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

Records and single-constructor classes use constructor arguments. Maps preserve column labels and raw JDBC values. JOJOs map declared properties and retain unconsumed columns as dynamic members. Duplicate labels in the dynamic members or Maps use the last column's value.

Use `@MappingCreator` to select an implementation or custom factory. JDBC mapping does not synthesize nested object graphs or update existing objects.

## Recommended: JOJO

**For most JDBC query results, we recommend JOJO.**

JOJO combines typed Java properties with dynamic members. Declare the fields your application relies on, while unconsumed columns are retained as dynamic members.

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

This combines the type safety of POJOs with the flexibility of Maps, making JOJO a good fit for evolving query results. Use POJOs or Records for strictly defined data contracts, and Maps for fully dynamic structures. For more about JOJO and object nodes, see [Modeling — Object Nodes](/docs/modeling#object-nodes).


## Column Mapping

### Automatic matching

By default, `user_name` maps to `userName`. Change the policy with `@JdbcMappingOptions(columnNaming = ...)`.

| ColumnNamingPolicy | Matching order |
| --- | --- |
| `EXACT` | Exact label |
| `INSENSITIVE` | Exact, then case-insensitive |
| `INSENSITIVE_SNAKE` (default) | Exact, case-insensitive, then snake_case |

Ambiguous matches within the same tier fail explicitly.

### Explicit mappings and projection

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

Explicit mappings take precedence over automatic matching. SQL column aliases are also supported. The default `REQUIRE_ALL` projection requires all mapped columns; `PRESENT_ONLY` leaves missing mutable properties at their initial values. Required constructor arguments cannot be ignored.

For a nested target property such as `$.profile.name`, specify a flat source column explicitly. All intermediate target objects must already exist.

## Null Handling and Computed Values

SQL NULL maps to Java `null` for reference types. Mapping it to a primitive throws a `BindingException`.

Use `@Mapping.compute` to apply a default value or calculate a property from one or more columns:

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

The generated code calls the default method directly. Use boxed input types to receive SQL NULL and a primitive return type for a primitive target. JDBC compute uses supported JDBC input types and default-method references.

## Custom Value Codecs

Declare a `ValueCodec<V, R>` field on the mapper interface to map a column into a domain value:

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

For supported direct codecs, generated code reads the declared raw type and calls the codec without Runtime registration. SQL NULL bypasses the codec. See [Value Codecs](/docs/value-codecs) and [Compiled extension scope](/docs/compiled#extension-scope).

Invalid mapping definitions fail at compile time where possible. Missing required or ambiguous columns fail when the actual column layout is resolved. Driver conversion errors and SQL exceptions can occur at runtime.

## Framework Integration

Use the generated mapper directly with Spring JDBC:

```java
List<User> users = jdbcTemplate.query(
        "SELECT user_name, age FROM users", mapper::users);
```

Spring handles query execution and resources; SJF4J maps the results. With `sjf4j-spring` or Spring Boot Starter, mapper interfaces can be injected using `@Autowired`. See [Spring Integration](/docs/spring-integration#spring-jdbc). Plain JDBC requires no Spring dependency.

## Performance

Generated mapping avoids per-row column resolution and reflective property assignment. See [JDBC Result Mapping benchmarks](/docs/benchmarks#jdbc-result-mapping) and the [full benchmark report](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/jdbc-mapping-benchmark.md) comparing Spring JDBC, MyBatis, and SJF4J.

The benchmarks measure ResultSet traversal and object materialization, not SQL execution or network I/O.

**API Reference (latest release):** [@CompiledJdbcMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/jdbc/CompiledJdbcMapper.html) · [JdbcRowMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/mapping/JdbcRowMapper.html) · [@JdbcMappingOptions](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/jdbc/JdbcMappingOptions.html)
