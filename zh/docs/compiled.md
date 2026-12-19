---
title: "Compiled APIs"
description: "在编译期为数据绑定、对象导航、JSON Schema 校验、对象映射及 JDBC 结果映射生成专用 Java 实现。"
translationSourceSha: "70bb7e966d652a621d7ec0286ab5a3c18544edc7"
---

# Compiled APIs {#compiled-apis}

**运行时灵活，编译期高效。** SJF4J 可在编译期间将带注解的 Java 接口转换为专用实现。生成的是**普通、可读的 Java 源码**，可以查看、调试，也能由 JVM 优化。

Compiled API 是灵活的 Runtime API 的补充。两者操作同一 [OBNT 模型](/docs/modeling)，在各自操作契约内共享属性、值类型及多态语义。类型、表达式或 Schema 已知且操作稳定时使用 Compiled API；这些输入需要动态变化时使用 Runtime API。

## 工作原理 {#how-it-works}

首先定义一个描述目标操作的接口。SJF4J 的注解处理器会在构建期间分析接口，并生成对应实现。

<CompiledCodeComparison />

*上图中的生成实现只是简化示意，并非注解处理器的逐字输出。* 示例中，`User` 包含一个 `Address address` 属性，`Address` 包含一个 `String city` 属性。

像使用普通 Java API 一样调用接口：

```java
UserNavigator navigator = CompiledInstances.create(UserNavigator.class);
String city = navigator.getCity(user);
```

生成的类名为 `UserNavigator_Impl`。对于模型允许的操作，生成方法可以用直接的 Java 访问代替重复的路径解析和通用分派。模型中的部分结构需要动态处理时，同一方法可以结合专用访问与共享 Runtime 操作。编译针对操作进行专用化，而不是改变 Java 模型。

整个过程可以概括为：**声明接口 → 编译生成的 Java 代码 → 调用实现**。不需要额外的字节码解释器，也不需要中间 JSON 树。

## 可用的 Compiled APIs {#available-compiled-apis}

统一的编译时模型覆盖五类能力：

| 注解 | 生成能力 | 文档 |
| --- | --- | --- |
| `@CompiledBinder` | 针对指定数据格式和后端的读写方法 | [Binding](/docs/binding) |
| `@CompiledNavigator` | 面向 OBNT Node 与序列化输入的 JSONPath 导航 | [Navigating](/docs/navigating) |
| `@CompiledValidator` | 针对静态绑定 JSON Schema 的校验 | [Validating](/docs/validating) |
| `@CompiledMapper` | Java 对象之间的映射和更新 | [Object Mapping](/docs/mapping) |
| `@CompiledJdbcMapper` | JDBC `ResultSet` 到 Java 对象的直接映射 | [JDBC Mapping](/docs/jdbc-mapping) |

每种注解都会为接口生成单独的 `_Impl` 类，但支持的方法签名和编译规则取决于具体能力。

其中，`@CompiledJdbcMapper` 直接映射数据库列，而不是转换已有的 Java 对象图。它还可以利用 `ResultSetMetaData` 准备可复用、无状态的 `JdbcRowMapper<T>`。具体方法和示例参见对应功能文档。

## 定义与使用 Compiled 接口 {#getting-started}

将 `sjf4j-processor` 添加到注解处理器路径，同时在项目中保留正常的 SJF4J 依赖。Gradle 与 Maven 配置参阅[安装指南](/docs/installation)。Processor 属于构建时依赖；生成代码在执行时使用普通 SJF4J 库。

### 声明操作 {#declare-operations}

使用对应的 `@Compiled...` 注解标记接口，并按照具体操作注解或签名声明抽象方法。普通 Java default 方法可以组合生成的方法，static 方法仍保留在接口上。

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

尽量使用具体的声明类型。被注解接口与生成方法签名必须满足各操作的类型规则。公共字段或访问方法通常可直接使用；生成代码不会自动获得私有实现细节的访问权限。成员访问与构造规则参阅相应功能文档。

### 创建与复用实例 {#create-and-reuse-instances}

每次调用 `CompiledInstances.create(...)` 都会创建**新的生成类实例**，不会自动缓存。你可以自己持有实例、通过依赖注入管理，或在接口中声明共享字段：

```java
@CompiledNavigator
interface UserNavigator {
    UserNavigator INSTANCE = CompiledInstances.create(UserNavigator.class);

    @GetByPath("$.address.city")
    String getCity(User user);
}

String city = UserNavigator.INSTANCE.getCity(user);
```

尽可能一次创建、重复使用，不要在热点循环中反复构造实例。生成实现可能初始化可复用的元数据、正则表达式或校验 Plan。向 `CompiledInstances.create(type, backendBinder)` 传入匹配的后端 Binder 时，原生 Parser/Generator 配置会保留，但 `includeNulls`、`exactNumbers` 等 Compiled 配置来自 `@CompiledBinder`。参阅 [Binding](/docs/binding#configuration)。

在 **Spring Framework 6.2+** 中，`sjf4j-spring` 可通过 `@EnableSjf4j` 注册生成接口。**Spring Boot 3.x（Spring Framework 6.2+）** 则可以直接使用 Starter，无须额外配置。两者都支持 `@Autowired`，不必手动调用 `CompiledInstances.create()`。参阅 [Spring Integration](/docs/spring-integration)。

### 查看生成源码 {#inspect-generated-source}

生成的 Java 类以接口名加 `_Impl` 结尾，位于标准的注解处理输出目录：

| 构建工具 | 常见生成源码目录 |
| --- | --- |
| Gradle | `build/generated/sources/annotationProcessor/java/main/` |
| Maven | `target/generated-sources/annotations/` |

打开 `UserNavigator_Impl.java` 即可检查实际生成代码。它是普通 Java 源码，可以直接用 IDE 调试。

### 声明变更后重新编译 {#recompile-when-declarations-change}

模型声明、操作注解或扩展字段变更后，应重新编译受影响的接口。Compiled Validator 也会在编译期间分析 Schema 资源：仅修改 Schema 文件可能不会触发 Java 注解处理。应将 Schema 资源纳入构建输入，或在其变更后执行干净的重新构建。

如果 `CompiledInstances.create()` 提示找不到实现，检查对应 Source Set 是否启用了注解处理器、编译是否成功，以及生成类是否位于应用 Classpath。Factory 不会在执行期间生成替代实现。

## 自定义扩展 {#custom-extensions}

直接在 Compiled 接口中声明 `ValueCodec<V, R>`、`ExternalNode<N, C>` 或 `RegexEngine` 字段。注解处理器根据字段声明类型发现扩展，无须全局注册或额外发现注解。Codec 字段上的 `@NodeValue` 是可选的，用于指定命名格式或默认格式。`@NodeProperty`、`@OneOf` 等模型注解仍声明在 Java 模型中，而不是扩展字段。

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

### 共享扩展 {#sharing-extensions}

通过普通 Java 接口继承复用扩展字段：

```java
interface AppExtensions {
    ValueCodec<Money, String> MONEY = MoneyCodecs.TEXT;
}

@CompiledBinder
interface OrderBinder extends AppExtensions {
    @Read Order read(String json);
}
```

自定义字段仅从当前 Compiled 接口及其父接口发现，不扫描无关接口。因此两个 Compiled 接口可以为同一 Java 模型选择不同扩展，而不改变全局行为。

| 扩展 | 声明规则 |
| --- | --- |
| ValueCodec | 具体业务值类和 Raw 类；每种值类型的格式名称唯一，至多一个声明的默认格式 |
| ExternalNode | 使用 `ExternalNode<N, C>` 声明具体节点及子节点类；根类型不得重叠 |
| RegexEngine | 接口扩展作用域内至多一个 Engine |

不能通过自定义 Codec 或 Adapter 替换原生 OBNT 表示。内置 Codec 自动可用。各扩展的具体契约参阅对应指南。

## Runtime API 与 Compiled API {#runtime-vs-compiled}

根据操作在执行前能够确定多少信息来选择 API：

| | Runtime API | Compiled API |
| --- | --- | --- |
| 定义方式 | 运行时选择和配置 | 通过带注解的接口声明 |
| 表达式与类型 | 可以动态变化 | 必须满足静态编译规则 |
| 执行方式 | 通用结构化处理 | 专用生成 Java 代码 |
| 配置要求 | 无须注解处理器 | 构建时启用注解处理 |
| 适用场景 | 动态、临时性操作 | 稳定、高频的操作 |

两者都操作 SJF4J 的 [OBNT (Object-Based Node Tree)](/docs/modeling)，因此使用 Compiled API 并不需要更换 Java 对象模型。

### 扩展作用域 {#extension-scope}

两类 API 共享 OBNT，但独立解析扩展：

| 扩展 | Compiled 执行 | Runtime 执行 |
| --- | --- | --- |
| ValueCodec | 类型级值注解、接口字段与内置 Codec | 类型级值注解与 ValueRegistry |
| ExternalNode | 接口局部 Adapter 声明 | ExternalRegistry，包括已安装的后端集成 |
| RegexEngine | 接口声明的 Engine，或操作默认 Engine | Runtime 配置的 Engine |

生成代码可以直接引用接口局部扩展。这些声明不进行全局注册。同样，Runtime 注册不属于编译期声明：注解处理无法推断应用启动时任意执行的注册代码。

需要时，可在两个作用域复用同一 Codec 字段：

```java
// Only if Runtime operations also need this codec:
ValueRegistry.register(AppExtensions.MONEY, "", false);

Sjf4j sjf = new Sjf4j();

// The compiled declaration is inherited independently:
OrderBinder binder = CompiledInstances.create(OrderBinder.class);
```

静态类型操作使用当前 Compiled 接口可见的模型和扩展。未知值（例如声明为 Object 的属性）以及委托给通用 Runtime API 的操作使用 Runtime 元数据。因此仅在 Runtime 注册的 Codec 不会自动将静态编译的 POJO 变成逻辑 Value Node。反过来也一样：局部 Codec 或 Adapter 不会自动提供给无关 Runtime 操作。

内置后端 Binding 与动态访问可通过 Runtime 支持处理相应的原生树表示，无须局部 Adapter 声明。静态选择自定义 Adapter 操作则需要局部发现；参阅 [External Nodes](/docs/external-nodes)。

### 编译限制与回退 {#compilation-limits-and-fallback}

Compiled 操作在各自操作契约内保持共享 OBNT 概念的语义，但不承诺所有 Runtime 操作都能生成代码。Binding、Mapping、Navigation 与 Validation 在各自公开契约不同时，具有不同的属性、构造与修改规则。

生成方法可以使用直接的类型化访问、动态节点访问，或将完整语义单元委托给 Runtime 操作。动态访问（例如访问声明为 Object 的值的成员）本身并不意味着 Fallback：外围操作仍可以由生成代码完成。

Fallback 针对具体能力，而非全局开关：

| Compiled API | Runtime 委托 |
| --- | --- |
| Binder | 可将部分值或包含该值的对象（包括根对象）交给 Runtime Binding |
| Mapper | 可对部分值使用 Runtime 转换；无整方法 Fallback 选项 |
| JDBC Mapper | 可对部分列使用 Runtime 转换；无通用 Row Mapper Fallback |
| Navigator | Node Navigation：不支持的 Find 谓词可以使用 Runtime 求值；序列化输入：`fallback = true` 允许对流式不支持的选择器进行局部物化 |
| Validator | `fallback = true` 允许整个校验方法委托给 SchemaPlan；ValidationResult 方法需要启用该选项 |

Navigator 和 Validator 的 `fallback` 默认为 false。无效声明与超出允许回退边界的不支持操作会被拒绝，而不会被静默忽略。Fallback 不是输入无效时的重试机制。

通用 Runtime 委托使用 Runtime 元数据，详见[扩展作用域](#extension-scope)。RegexEngine 的选择与对应谓词或校验 Fallback 共享。支持的方法签名、操作及限制参阅对应功能指南。

完整的 [Optional](/docs/modeling#optional) 支持目前仅限 Runtime API。

## Dynamic Compiler {#dynamic-compiler}

`sjf4j-dynamic-compiler` 是可选的动态编译工具，将原本在构建期完成的代码生成扩展到运行时，用于操作定义无法预先确定的场景。它在内存中调用现有 Annotation Processor 和 javac，再加载生成的实现。

主要用于测试和评测，例如针对外部工作负载评测 Compiled API。普通应用无须引入该模块。

以 JSON Schema 为例，`DynamicCompiler` 可以针对 OBNT Node 或序列化输入生成校验器：

```java
import org.sjf4j.compiler.DynamicCompiler;
import org.sjf4j.compiler.validator.DynamicValidator;
import org.sjf4j.compiler.validator.DynamicStreamingValidator;

DynamicValidator validator = DynamicCompiler.compileValidator(schema);
boolean valid = validator.isValid(node);

DynamicStreamingValidator streaming = DynamicCompiler.compileStreamingValidator(schema);
boolean validJson = streaming.isValid(jsonBytes);
```

如需在校验失败时抛出异常，使用 `compileRequireValidator()` 或 `compileStreamingRequireValidator()`。每次编译只生成所选操作（`isValid` 或 `requireValid`）；调用未编译的操作会抛出 `UnsupportedOperationException`。默认要求直接编译，可显式启用 fallback。

### 成本与收益 {#dynamic-compilation-cost}

动态编译以较高的一次性编译成本换取专用化执行。以简单对象 Schema 为例，JDK 25 下的一次 [JMH Quick 评测](https://github.com/sjf4j-projects/sjf4j/actions/runs/48864558850) 得到：

| | Runtime | Compiled (APT) | Dynamic |
| --- | ---: | ---: | ---: |
| 准备耗时 | 0.47 ms | 构建期 | 135 ms |
| 准备内存分配量 | 13.5 KB | 构建期 | 28.1 MB |
| 校验耗时 | 231 ns/op | 152 ns/op | 153 ns/op |
| 校验内存分配量 | 200 B/op | 32 B/op | 32 B/op |

Runtime 准备包含解析与 Plan 构建，Dynamic 准备包含代码生成、编译与类加载。校验针对同一个预解析的有效输入反复执行。内存分配量是累计堆内存分配，并非峰值或保留内存。以上是预热后 JVM 的诊断数据，用于说明成本与收益，并非性能承诺。

当运行时提供的操作定义需要专用化执行时，动态编译才有价值。应一次编译、多次使用；定义频繁变化时优先使用 Runtime API，定义稳定时优先使用构建期 Compiled API。

### 要求与限制 {#dynamic-compiler-requirements}

- 需要 JDK（Java 8+），或包含 javac 及所需 JAR 文件系统 Provider 的运行镜像。
- 支持普通 Classpath 和基于文件的 URLClassLoader；不支持嵌套可执行 JAR、仅通过 Module Path 提供的依赖，以及 Native Image 中的动态编译。
- 编译为同步操作，无自动缓存。每次编译使用独立的 ClassLoader；相关引用释放后，生成类才具备被 JVM 卸载的条件。

更多细节参阅 [Dynamic Compiler 模块](https://github.com/sjf4j-projects/sjf4j/tree/main/sjf4j-dynamic-compiler)。

## 性能 {#performance}

Compiled API 生成专用 Java 代码，减少重复解释、类型解析和通用分派。尽可能使用具体属性及元素类型、稳定声明和可复用实例。模型的动态部分仍有价值；Compiled 操作无须全部直接执行即可从专用化中获益。收益随工作负载变化；性能数据与测试方法参阅 [Benchmarks](/docs/benchmarks)。

**API 参考（最新发布版本）：** [CompiledInstances](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/CompiledInstances.html) · [@CompiledBinder](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/binding/CompiledBinder.html) · [@CompiledJdbcMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/jdbc/CompiledJdbcMapper.html) · [@CompiledNavigator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/path/CompiledNavigator.html) · [@CompiledMapper](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/mapping/CompiledMapper.html) · [@CompiledValidator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/CompiledValidator.html)
