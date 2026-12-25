---
title: "Spring Integration"
description: "Integrate compiled SJF4J APIs with Spring Framework or Spring Boot using automatic Bean registration."
---

# Spring Integration

SJF4J registers its generated interfaces as ordinary Spring Beans. With **Spring Framework**, enable registration once using `@EnableSjf4j`. With **Spring Boot**, the starter enables the same integration automatically. No annotations on the generated implementations or manual `CompiledInstances.create()` calls are needed.

The integration is built and tested with **Spring Framework 7.1.1** and **Spring Boot 4.2.1** (Java 17+). Spring Framework 6.2+ and Spring Boot 3.x with Spring Framework 6.2+ remain supported. The framework-independent SJF4J core still supports Java 8+. These integrations manage Compiled API instances; Runtime APIs can be used in any Spring application without an integration module.

## Installation

### Spring Framework (without Boot)

Add `sjf4j-spring` and the annotation processor:

::: code-group

```kotlin [Gradle (Kotlin DSL)]
implementation("org.sjf4j:sjf4j-spring:{version}")
annotationProcessor("org.sjf4j:sjf4j-processor:{version}")
```

```xml [Maven]
<dependency>
    <groupId>org.sjf4j</groupId>
    <artifactId>sjf4j-spring</artifactId>
    <version>{version}</version>
</dependency>
```

:::

Enable SJF4J once in your Spring configuration:

```java
@Configuration
@EnableSjf4j
public class AppConfig {
}
```

Existing Spring component scanning or Bean configuration still controls your application services; SJF4J registers compiled interfaces from its generated index, without scanning their packages.

### Spring Boot

Add the starter and annotation processor. The starter enables the same registration **without `@EnableSjf4j`**:

::: code-group

```kotlin [Gradle (Kotlin DSL)]
implementation("org.sjf4j:sjf4j-spring-boot-starter:{version}")
annotationProcessor("org.sjf4j:sjf4j-processor:{version}")
```

```xml [Maven]
<dependency>
    <groupId>org.sjf4j</groupId>
    <artifactId>sjf4j-spring-boot-starter</artifactId>
    <version>{version}</version>
</dependency>
```

:::

Both integration artifacts include `sjf4j-core` transitively. Add the desired `sjf4j-backend-*` module explicitly for a non-Simple JSON backend or YAML, and `sjf4j-schema` when using JSON Schema validation. Installing the starter does not select Jackson or install the SJF4J Jackson adapter. Configure annotation processing in every source module that declares Compiled interfaces; for Maven, see [Installation](/docs/installation#compiled-apis).

## Automatic Bean Registration

Define a compiled interface:

```java
@CompiledMapper
public interface UserMapper {
    UserDto toDto(User user);
}
```

Inject it in a Spring service:

```java
@Service
public class UserService {
    private final UserMapper mapper;

    public UserService(UserMapper mapper) {
        this.mapper = mapper;
    }

    public UserDto convert(User user) {
        return mapper.toDto(user);
    }
}
```

This works for all five compiled API families:

| Annotation | Spring-managed API |
| --- | --- |
| `@CompiledMapper` | Java object mapping |
| `@CompiledNavigator` | JSONPath / JSON Pointer navigation |
| `@CompiledBinder` | Generated data binding |
| `@CompiledJdbcMapper` | JDBC result mapping |
| `@CompiledValidator` | JSON Schema validation |

### Discovery and Bean lifecycle {#discovery-and-bean-lifecycle}

At compilation, the annotation processor generates `_Impl` classes and `META-INF/sjf4j/compiled.interfaces`. At startup, the integration reads all matching indexes on the application classpath, including dependency JARs. No package scanning or Spring annotations on generated classes are required.

| Aspect | Default behavior |
| --- | --- |
| Discovery | All indexed Compiled interfaces on the classpath |
| Bean name | Fully qualified binary name of the interface |
| Scope | Lazy singleton per application context |
| Creation | `CompiledInstances.create(interfaceType)` |
| Existing Bean | Skip automatic registration when a Bean of the interface type already exists |

Inject by interface type, as in the example above. Ordinary constructor injection, `@Autowired`, `ObjectProvider` and collection injection work. Lazy initialization does not defer creation beyond the point where a consumer actually needs the Bean.

If an index references an unavailable class or generated implementation, context initialization fails. Keep generated classes and indexes together when packaging or merging dependency JARs.

## Runtime Configuration {#runtime-configuration}

The integration registers Compiled interfaces only. It does not automatically create a `Sjf4j` or `NodeConfig` Bean, import Spring Boot's Jackson ObjectMapper settings, or change the global Sjf4j instance.

To share a configured Runtime instance, declare it as an ordinary Bean. For example, after adding `sjf4j-backend-jackson2`:

```java
@Configuration
public class JsonConfig {
    @Bean
    public Sjf4j sjf4j() {
        JsonFactory factory = new JsonFactory()
                .enable(JsonParser.Feature.ALLOW_COMMENTS);

        return Sjf4j.builder()
                .jsonProvider(Jackson2BinderProvider.of(factory))
                .includeNulls(false)
                .build();
    }
}
```

Inject `Sjf4j` wherever Runtime binding or mapping is needed. Runtime options apply to this instance, not to independently generated Compiled APIs. See [Backend Configuration](/docs/backends#backend-configuration).

## Customizing Compiled Beans {#customizing-compiled-beans}

An explicitly declared Bean of a Compiled interface takes precedence over automatic registration, including prototype Beans. Declare the interface as the Bean's return type so Spring can identify it before initialization.

For example, use the configured Jackson 2 backend from the previous section in a Compiled Binder:

```java
@CompiledBinder(backend = Backend.JACKSON2, includeNulls = false)
public interface UserBinder {
    @Read User read(String json);
    @Write String write(User user);
}
```

```java
@Configuration
public class UserBinderConfig {
    @Bean
    public UserBinder userBinder(Sjf4j sjf4j) {
        return CompiledInstances.create(UserBinder.class, sjf4j.jsonBinder());
    }
}
```

The explicit Bean supplies native parser and generator settings to the generated binder. Compiled binding policies, including includeNulls and exactNumbers, still come from the interface annotation, not the injected Runtime configuration. Automatic registration of other Compiled interfaces remains enabled. See [Binding](/docs/binding#configuration).

## Custom Integration

If you use a different Spring version or prefer full control over Bean registration, you can integrate SJF4J without `sjf4j-spring` or `sjf4j-spring-boot-starter`. Use your application's own Spring dependencies, `sjf4j-core`, the annotation processor, and any required SJF4J modules.

Register compiled interfaces explicitly as Spring Beans:

```java
@Configuration
public class MySjf4jConfig {

    @Bean
    public UserMapper userMapper() {
        return CompiledInstances.create(UserMapper.class);
    }
}
```

For manual registration of every compiled interface, omit the integration module or disable its automatic configuration. In Spring Boot, automatic registration can be excluded using `@SpringBootApplication(exclude = Sjf4jAutoConfiguration.class)`. For custom automatic registration, read `META-INF/sjf4j/compiled.interfaces` from the classpath and register the indexed interfaces as Beans. Use [CompiledBeanDefinitionRegistrar.java](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-spring/src/main/java/org/sjf4j/spring/CompiledBeanDefinitionRegistrar.java) as a reference and adapt it to your Spring version.

## Spring Converter

A compiled mapper can implement Spring's standard `Converter<S, T>` interface:

```java
@CompiledMapper
public interface CarMapper extends Converter<Car, CarDto> {

    @Override
    @Mapping(target = "seats", source = "seatConfiguration")
    CarDto convert(Car car);
}
```

You can inject `CarMapper` directly in either Spring setup. In a Spring Boot MVC application, MVC also discovers `Converter` Beans and registers them in its own conversion service:

```java
@Autowired
@Qualifier("mvcConversionService")
private ConversionService conversionService;

// In a service method:
CarDto dto = conversionService.convert(car, CarDto.class);
```

A custom `ConversionService` is not automatically guaranteed to contain these converters. SJF4J does not currently delegate nested compiled mappings to a Spring `ConversionService`.

See [Object Mapping](/docs/mapping) for the framework-independent mapping APIs.

## Spring JDBC

`@CompiledJdbcMapper` also works directly with Spring's `JdbcTemplate`. It does not execute SQL or manage JDBC resources.

```java
@CompiledJdbcMapper
public interface UserJdbcMapper {
    List<User> users(ResultSet rs);
}
```

Inject the mapper and `JdbcTemplate` into a repository:

```java
@Repository
public class UserRepository {

    @Autowired
    private UserJdbcMapper mapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    public List<User> findAll() {
        return jdbcTemplate.query(
                "SELECT id, name FROM users", mapper::users);
    }
}
```

This uses the generated mapper directly as a `ResultSetExtractor`. Spring manages connections and SQL execution; SJF4J consumes and maps the `ResultSet`. Applications using this example also need Spring JDBC (for example, `spring-boot-starter-jdbc`).

When a repository needs to control the cursor loop, prepare a row mapper once from the ResultSet metadata. The example below assumes `userRows` is injected as a Spring Bean.

```java
@CompiledJdbcMapper
public interface UserRows {
    JdbcRowMapper<User> prepare(ResultSetMetaData metadata);
}

// In a repository method:
List<User> users = jdbcTemplate.query("SELECT id, name FROM users", rs -> {
    JdbcRowMapper<User> rowMapper = userRows.prepare(rs.getMetaData());
    List<User> result = new ArrayList<>();
    while (rs.next()) {
        result.add(rowMapper.map(rs));
    }
    return result;
});
```

The prepared mapper maps the current row without advancing the cursor or closing JDBC resources. Its column layout is reusable for ResultSets with the same layout. For ordinary list queries, prefer the simpler direct ResultSet method shown above. See [JDBC Result Mapping](/docs/jdbc-mapping#prepared-row-mapping).

## HTTP JSON and YAML (Spring MVC)

Use SJF4J for Spring MVC JSON/YAML request and response bodies with a custom `HttpMessageConverter`. Spring Boot registers it as a Bean; plain Spring MVC uses `WebMvcConfigurer.extendMessageConverters()`.

[Sjf4jHttpMessageConverter](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-spring/src/test/java/org/sjf4j/spring/example/Sjf4jHttpMessageConverter.java) is an application-owned example in the test sources, not a class shipped by the integration artifact. Adapt it to your application; see its [tests](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-spring/src/test/java/org/sjf4j/spring/example/Sjf4jHttpMessageConverterTest.java). It uses Runtime Binding and supports generic target types. Add the desired JSON backend module and, for YAML, `sjf4j-backend-snake`.

When an application has multiple converters for JSON, their order and supported media types determine which is used. Configure the converter order deliberately rather than assuming a newly registered Bean replaces Jackson.

**Note:** SJF4J has its own binding semantics and may not be fully compatible with Jackson. See [Binding](/docs/binding).

## Troubleshooting {#troubleshooting}

| Symptom | Check |
| --- | --- |
| No Bean of a Compiled interface | Integration enabled; annotation processing ran in the declaring module; generated index is packaged |
| Cannot load an indexed class | Generated implementation and dependencies are present; stale indexes were removed by a clean build |
| Native binder constructor not found | Injected Binder matches the backend fixed by `@CompiledBinder` |
| Runtime Bean settings do not affect a Compiled Binder | Configure compiled policies on the annotation and explicitly supply native settings if needed |

For generated-source inspection, see [Compiled APIs](/docs/compiled#inspect-generated-source).

## Configuration & Limitations

Both integrations support ordinary Spring injection, `ObjectProvider`, collections, and Bean post-processing.

**Current limits:**

- Generated implementations are `final`. Spring AOP on these Beans requires interface-based JDK proxies (for example, `spring.aop.proxy-target-class=false`), not CGLIB subclass proxies.
- `@CompiledMapper(importing = ...)` creates imported mappers internally; those instances are not shared with Spring-managed Beans.
- Spring AOT and GraalVM Native Image are not yet supported by these integrations.
- Neither integration replaces Spring MVC's JSON `HttpMessageConverter` or Spring's validation infrastructure.

For implementation details, see the [Spring Framework integration](https://github.com/sjf4j-projects/sjf4j/tree/main/sjf4j-spring) and [Spring Boot Starter](https://github.com/sjf4j-projects/sjf4j/tree/main/sjf4j-spring-boot-starter).
