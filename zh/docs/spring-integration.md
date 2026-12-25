---
title: "Spring 集成"
description: "通过自动 Bean 注册，在 Spring Framework 和 Spring Boot 中使用 SJF4J Compiled API。"
translationSourceSha: "3c10f497a6464912e3dd671e5020302e95ed44cc"
---

# Spring 集成 {#spring-integration}

SJF4J 可以将生成的接口注册为普通 Spring Bean。在 **Spring Framework** 中，通过 `@EnableSjf4j` 启用一次；在 **Spring Boot** 中，Starter 会自动启用相同的集成。不需要为生成类添加 Spring 注解，也不必手动调用 `CompiledInstances.create()`。

集成模块当前基于 **Spring Framework 7.1.1** 和 **Spring Boot 4.2.1** 构建并测试（Java 17+）。同时继续支持 Spring Framework 6.2+，以及使用 Spring Framework 6.2+ 的 Spring Boot 3.x。不依赖 Spring 的 SJF4J Core 仍支持 Java 8+。集成模块负责管理 Compiled API 实例；任何 Spring 应用均可直接使用 Runtime API，无须集成模块。

## 安装 {#installation}

### Spring Framework（不使用 Boot） {#spring-framework-without-boot}

添加 `sjf4j-spring` 和注解处理器：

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

在 Spring 配置中启用 SJF4J：

```java
@Configuration
@EnableSjf4j
public class AppConfig {
}
```

应用原有的 Spring 组件扫描和 Bean 配置不受影响。SJF4J 通过生成的索引注册Compiled 接口，而不依赖扫描这些接口所在的包。

### Spring Boot {#spring-boot}

添加 Starter 和注解处理器。Starter 会自动启用注册，**无需 `@EnableSjf4j`**：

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

两种集成模块都会通过传递依赖引入 `sjf4j-core`。使用非 Simple JSON 后端或 YAML 时，显式引入所需的 `sjf4j-backend-*` 模块；使用 JSON Schema 校验时引入 `sjf4j-schema`。安装 Starter 不会选择 Jackson 或安装 SJF4J Jackson Adapter。每个声明 Compiled 接口的源码模块均需配置注解处理器；Maven 配置参阅 [Installation](/docs/installation#compiled-apis)。

## 自动注册 Bean {#automatic-bean-registration}

定义一个Compiled 接口：

```java
@CompiledMapper
public interface UserMapper {
    UserDto toDto(User user);
}
```

在 Spring Service 中注入：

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

所有五类 Compiled API 都支持这种方式：

| 注解 | Spring 管理的功能 |
| --- | --- |
| `@CompiledMapper` | Java 对象映射 |
| `@CompiledNavigator` | JSONPath / JSON Pointer 导航 |
| `@CompiledBinder` | 生成的数据绑定 |
| `@CompiledJdbcMapper` | JDBC 结果映射 |
| `@CompiledValidator` | JSON Schema 校验 |

### 发现与 Bean 生命周期 {#discovery-and-bean-lifecycle}

注解处理器在编译期生成 `_Impl` 类与 `META-INF/sjf4j/compiled.interfaces`。应用启动时，集成模块读取应用 Classpath 上的所有匹配索引，包括依赖 JAR 中的索引。不需要包扫描，也不需要在生成类上添加 Spring 注解。

| 项目 | 默认行为 |
| --- | --- |
| 发现范围 | Classpath 上所有已索引的 Compiled 接口 |
| Bean 名称 | 接口的完整二进制类名 |
| 作用域 | 每个 ApplicationContext 内延迟初始化的单例 |
| 创建方式 | `CompiledInstances.create(interfaceType)` |
| 已有 Bean | 存在该接口类型的 Bean 时跳过自动注册 |

如上例，按接口类型注入即可。支持普通构造器注入、`@Autowired`、`ObjectProvider` 与集合注入。延迟初始化并不意味着消费 Bean 需要该依赖时仍不创建它。

如果索引引用了不可用的类或生成实现，容器初始化会失败。打包或合并依赖 JAR 时应一并保留生成类和索引。

## Runtime 配置 {#runtime-configuration}

集成模块仅注册 Compiled 接口，不会自动创建 `Sjf4j` 或 `NodeConfig` Bean，不会导入 Spring Boot 的 Jackson ObjectMapper 配置，也不会改变全局 Sjf4j 实例。

如果需要共享配置后的 Runtime 实例，将其声明为普通 Bean 即可。例如，引入 `sjf4j-backend-jackson2` 后：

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

在需要 Runtime Binding 或 Mapping 的地方注入 `Sjf4j`。Runtime 选项作用于此实例，不影响独立生成的 Compiled API。参阅 [Backend Configuration](/docs/backends#backend-configuration)。

## 定制 Compiled Bean {#customizing-compiled-beans}

显式声明的 Compiled 接口 Bean 优先于自动注册，包括 prototype Bean。应使用接口作为 Bean 方法返回类型，使 Spring 能够在初始化之前识别它。

例如，让 Compiled Binder 使用上一节配置的 Jackson 2 后端：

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

显式 Bean 向生成 Binder 提供原生 Parser 与 Generator 配置。includeNulls 与 exactNumbers 等 Compiled Binding 策略仍来自接口注解，而不是注入的 Runtime 配置。其他 Compiled 接口的自动注册仍然生效。参阅 [Binding](/docs/binding#configuration)。

## 自定义集成 {#custom-integration}

如果使用不同版本的 Spring，或希望自行控制 Bean 注册，可以不依赖 `sjf4j-spring` 和 `sjf4j-spring-boot-starter`。使用应用自己的 Spring 依赖、`sjf4j-core`、注解处理器及所需的 SJF4J 模块即可。

将 Compiled API 接口显式注册为 Spring Bean：

```java
@Configuration
public class MySjf4jConfig {

    @Bean
    public UserMapper userMapper() {
        return CompiledInstances.create(UserMapper.class);
    }
}
```

如果需要手动注册全部 Compiled 接口，不引入集成模块或禁用自动配置即可。在 Spring Boot 中可以使用 `@SpringBootApplication(exclude = Sjf4jAutoConfiguration.class)` 排除自动注册。如果需要自定义自动注册机制，可读取 Classpath 上的 `META-INF/sjf4j/compiled.interfaces`，将索引中的接口注册为 Bean。参考 [CompiledBeanDefinitionRegistrar.java](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-spring/src/main/java/org/sjf4j/spring/CompiledBeanDefinitionRegistrar.java)，并根据自己的 Spring 版本进行适配。

## Spring Converter {#spring-converter}

Compiled Mapper 可以实现 Spring 标准的 `Converter<S, T>` 接口：

```java
@CompiledMapper
public interface CarMapper extends Converter<Car, CarDto> {

    @Override
    @Mapping(target = "seats", source = "seatConfiguration")
    CarDto convert(Car car);
}
```

两种 Spring 集成方式都能直接注入 `CarMapper`。在 Spring Boot MVC 应用中，MVC 还会发现 `Converter` Bean 并将其注册到 MVC 的转换服务中：

```java
@Autowired
@Qualifier("mvcConversionService")
private ConversionService conversionService;

// In a service method:
CarDto dto = conversionService.convert(car, CarDto.class);
```

自定义的 `ConversionService` 不保证自动包含这些 Converter。目前 SJF4J 不会将嵌套的 Compiled Mapping 委托给 Spring `ConversionService`。

不依赖框架的映射 API 参阅 [Object Mapping](/docs/mapping)。

## Spring JDBC {#spring-jdbc}

`@CompiledJdbcMapper` 可以直接与 Spring `JdbcTemplate` 配合使用，但它本身不执行 SQL，也不管理 JDBC 资源。

```java
@CompiledJdbcMapper
public interface UserJdbcMapper {
    List<User> users(ResultSet rs);
}
```

将 Mapper 和 `JdbcTemplate` 注入 Repository：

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

这里生成的 Mapper 直接作为 `ResultSetExtractor` 使用。Spring 负责连接、SQL 执行和资源管理，SJF4J 负责消费和映射 `ResultSet`。使用此示例还需要 Spring JDBC 依赖，例如 `spring-boot-starter-jdbc`。

Repository 需要自行控制游标循环时，可以根据 ResultSet 元数据准备一次行映射器。下例假设 `userRows` 已作为 Spring Bean 注入。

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

准备好的 Mapper 映射当前行，不推进游标，也不关闭 JDBC 资源；列布局可在相同布局的 ResultSet 上复用。普通列表查询优先使用前面更简单的直接 ResultSet 方法。参阅 [JDBC Result Mapping](/docs/jdbc-mapping#prepared-row-mapping)。

## HTTP JSON 与 YAML（Spring MVC） {#http-json-and-yaml-spring-mvc}

在 Spring MVC 中，可以通过自定义 `HttpMessageConverter` 使用 SJF4J 处理 JSON/YAML 请求体和响应体。Spring Boot 可直接注册为 Bean；纯 Spring MVC 则通过 `WebMvcConfigurer.extendMessageConverters()` 添加。

[Sjf4jHttpMessageConverter](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-spring/src/test/java/org/sjf4j/spring/example/Sjf4jHttpMessageConverter.java) 是测试源码中的应用自有示例，并非集成模块发布的类。可按需移植到应用中，参阅对应[测试](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-spring/src/test/java/org/sjf4j/spring/example/Sjf4jHttpMessageConverterTest.java)。该示例使用 Runtime Binding，并支持泛型目标类型。引入所需的 JSON 后端模块；需要 YAML 时引入 `sjf4j-backend-snake`。

如果应用中有多个 JSON Converter，其顺序及支持的 Media Type 决定最终使用哪一个。应显式配置 Converter 顺序，不要假设新增 Bean 会自动替换 Jackson。

**注意：** SJF4J 有独立的数据绑定语义，未必与 Jackson 完全兼容。参阅 [Binding](/docs/binding)。

## 常见问题 {#troubleshooting}

| 现象 | 检查项 |
| --- | --- |
| 找不到 Compiled 接口的 Bean | 集成已启用；声明接口的模块执行了注解处理；生成索引已打包 |
| 无法加载索引中的类 | 生成实现及依赖存在；通过干净构建去除过期索引 |
| 找不到原生 Binder 构造器 | 注入的 Binder 与 `@CompiledBinder` 固定的后端一致 |
| Runtime Bean 配置不影响 Compiled Binder | 在注解上配置 Compiled 策略，按需显式传入原生配置 |

查看生成源码参阅 [Compiled APIs](/docs/compiled#inspect-generated-source)。

## 配置与限制 {#configuration-limitations}

两种集成都支持常规 Spring 注入、`ObjectProvider`、集合注入及 Bean 后置处理。

**当前限制：**

- 生成的实现类是 `final`。如果需要对这些 Bean 使用 Spring AOP，应采用基于接口的 JDK 动态代理（例如 `spring.aop.proxy-target-class=false`），而不是通过 CGLIB 继承代理。
- `@CompiledMapper(importing = ...)` 会在内部创建被导入的 Mapper，它们不会与 Spring 管理的 Bean 共享实例。
- 当前集成尚不支持 Spring AOT 和 GraalVM Native Image。
- 这两种集成均不会自动替换 Spring MVC 的 JSON `HttpMessageConverter` 或 Spring 的校验框架。

实现细节参阅 [Spring Framework 集成](https://github.com/sjf4j-projects/sjf4j/tree/main/sjf4j-spring) 和 [Spring Boot Starter](https://github.com/sjf4j-projects/sjf4j/tree/main/sjf4j-spring-boot-starter)。
