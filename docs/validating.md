---
title: "Validating"
description: "Validate Java objects against JSON Schema with Runtime and Compiled APIs."
---

# Validating

SJF4J validates Java objects directly against **JSON Schema**, without serializing them or building intermediate JSON trees. It supports **Draft 2020-12, 2019-09, and 7**, with flexible Runtime validation and generated Compiled validators.

Validation works with POJOs, Maps, Lists, SJF4J nodes, and supported [external node models](/docs/external-nodes).

## Getting Started

Use an ordinary Java object:

```java
class User {
    public String name;
    public int age;
}
```

Define a schema in `src/main/resources/schemas/user.json`. Both examples below use this file:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "User",
  "description": "A user record",
  "type": "object",
  "properties": {
    "name": { "type": "string", "minLength": 1 },
    "age": { "type": "integer", "minimum": 0 }
  },
  "required": ["name"]
}
```

Add `sjf4j-schema` for Runtime validation and `sjf4j-processor` on the annotation processor path for Compiled validation. See [Installation](/docs/installation) for Gradle and Maven.

## Runtime Validation

Parse a JSON Schema once, create a reusable `SchemaPlan`, and validate Java objects directly. Here, `schemaJson` contains the JSON above:

```java
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate();

User user = new User();
user.name = "Alice";
user.age = 18;

boolean valid = plan.isValid(user);
ValidationResult result = plan.validate(user);
plan.requireValid(user);
```

Choose the result you need:

| API | Behavior |
| --- | --- |
| `isValid(value)` | Fast, fail-fast boolean check |
| `validate(value)` | Collect validation errors |
| `requireValid(value)` | Throw `ValidationException` on failure |

### Errors and annotations

`ValidationResult` reports the failed keyword, message, instance location, and schema location:

```java
user.name = "";

ValidationResult errors = plan.validate(user);
for (ValidationResult.Detail error : errors.getErrors()) {
    System.out.println(error.getKeyword() + ": "
            + error.getInstancePs().rootedPointerExpr()
            + " - " + error.getMessage());
}
```

Use `ValidationOptions` when you need fail-fast control, strict `format` assertions, or JSON Schema annotations:

```java
user.name = "Alice"; // Restore a valid instance.

ValidationOptions options = ValidationOptions.builder()
        .collectAnnotations(true)
        .build();

ValidationResult annotated = plan.validate(user, options);
annotated.getAnnotations(); // title, description, default, examples, etc.
```

Annotation collection is optional. By default, `SchemaPlan` treats `format` as an annotation rather than an assertion; enable `strictFormat` to check supported formats.

## Compiled Validation

`@CompiledValidator` generates Java validation code during annotation processing. It uses the same schema and Java model:

```java
@CompiledValidator
interface UserValidator {
    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    boolean isValid(User user);
}

UserValidator validator = CompiledInstances.create(UserValidator.class);
boolean valid = validator.isValid(user);
```

The generated implementation is `UserValidator_Impl`. Reuse the validator instance for repeated calls; generated checks avoid general-purpose schema evaluation when direct compilation is supported.

### Compilation and fallback

By default, `@CompiledValidator(fallback = false)` rejects unsupported schema constructs **at compile time**. To allow unsupported checks to use the Runtime `SchemaPlan`, opt in:

```java
@CompiledValidator(fallback = true)
interface UserDiagnostics {
    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    ValidationResult validate(User user);
}
```

Compiled methods accept one value and an optional `boolean strictFormat` parameter. Their return types determine the behavior:

| Return type | Behavior |
| --- | --- |
| `boolean` | Fail-fast result |
| `void` | Throw on validation failure |
| `ValidationResult` | Detailed results through Runtime fallback; requires `fallback = true` |

Common type, object, array, string, numeric, and composition constraints can compile directly. Some combinations, including complex `unevaluated*` tracking across schemas, require fallback.

See the [CompiledValidator reference](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/compiled-validator.md) for keyword coverage, limitations, and generated-code behavior.

## Schema References

SJF4J supports `$ref`, `$defs`, anchors, and referenced schemas. Register external documents with a `SchemaRegistry` before creating a Runtime plan:

```java
SchemaRegistry registry = new SchemaRegistry();
registry.index(
        URI.create("https://example.org/common"),
        JsonSchema.fromJson("{\"type\":\"string\"}")
);

SchemaPlan plan = JsonSchema.fromJson(
        "{\"$ref\":\"https://example.org/common\"}"
).formulate(registry);
```

For annotation-based or Compiled validation, `@ValidJsonSchema` also supports `externalSchemas` (inline mappings) and `externalSchemasRef` (a JSON mapping file). Within a `@CompiledValidator` interface, for example:

```java
@ValidJsonSchema(
        ref = "classpath:/schemas/user.json",
        externalSchemasRef = "classpath:/schemas/external.json")
boolean isValid(User user);
```

The mapping file associates **absolute retrieval URIs** with JSON Schema documents. It lets you resolve external references locally; SJF4J does not automatically fetch remote schemas over HTTP.

For larger offline schema sets, use `externalSchemasRef` to provide a URI-to-schema mapping file. Track schema resources as build inputs so changes trigger annotation processing. If runtime fallback is enabled, keep the mapping file available at runtime.

## Annotation-Based Validation

`@ValidJsonSchema` can also attach a schema to a Java type for **Runtime** validation, without a Compiled interface:

```java
@ValidJsonSchema(ref = "classpath:/schemas/user.json")
class User {
    public String name;
    public int age;
}

SchemaValidator validator = new SchemaValidator();
validator.requireValid(user);
```

`SchemaValidator` resolves type annotations (including annotated superclasses), caches their plans, and uses strict `format` checking by default. It is distinct from `SchemaPlan`, where you supply the schema explicitly.

For Compiled validators, `@ValidJsonSchema` may instead appear on a method or parameter; method annotations take precedence over parameter and type annotations.

## Security & Resource Limits {#security-resource-limits}

When processing untrusted schemas or data, limit resource consumption during schema planning and Runtime validation. Numeric planning and evaluation limits default to `0` (disabled); regex guards are enabled separately by default. The numeric values below are examples.

### Schema Planning Limits

```java
PlanningOptions planning = PlanningOptions.builder()
        .maxSchemas(10_000)
        .maxSchemaDepth(128)
        .build();

SchemaRegistry registry = new SchemaRegistry(planning);
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate(registry);
```

| Option | Limits |
| --- | --- |
| `maxSchemas` | New schema plans per planning operation; cached plans are not counted again |
| `maxSchemaDepth` | Active schema construction depth, including the root |

Exceeding either limit throws `SchemaException`. These limits apply to planning, not JSON parsing.

### Runtime Validation Limits

```java
ValidationOptions options = ValidationOptions.builder()
        .maxEvaluations(100_000)
        .maxEvaluationDepth(128)
        .maxErrors(100)
        .build();

ValidationResult result = plan.validate(user, options);
```

| Option | Limits |
| --- | --- |
| `maxEvaluations` | Combined schema plan and keyword evaluator invocations per validation |
| `maxEvaluationDepth` | Active schema evaluation depth, including the root |
| `maxErrors` | Number of collected assertion errors before stopping; ignored in boolean-only mode |

Exhausting an evaluation limit aborts validation: `validate()` returns a failed result, `isValid()` returns `false`, and `requireValid()` throws `ValidationException`.

These options apply to the Runtime `SchemaPlan` API, not directly generated Compiled validation code.

### Regex Safety {#regex-safety}

JSON Schema `pattern` and `patternProperties` use a pluggable `RegexEngine`. By default, SJF4J uses `Ecma262RegexEngine.DEFAULT`: a JDK-based engine with ECMA-262 compatibility adjustments and `RegexGuard.DEFAULT` enabled. The guard examines the original expression before normalization and compilation.

The default guard applies these checks:

| Check | Default policy |
| --- | --- |
| Expression length | At most 4096 UTF-16 code units |
| Group nesting | At most 32 levels |
| Numeric repetition bounds | At most 10000, including `{n}`, `{n,m}` and `{n,}` |
| Nested unbounded repetitions | Reject groups containing unbounded repetitions when the group itself is repeated without a bound, e.g. `(a+)+` |
| Adjacent unbounded repetitions | Reject repeated occurrences of the same simple atom, e.g. `.*.*` or `a*a+` |

A guard rejection throws `RegexRejectedException`; it is not an ordinary assertion failure. For Runtime Schema, constant patterns are compiled during planning. CompiledValidator checks default-engine patterns during annotation processing and stores compiled regexes for reuse in generated code. Guard checks do not run on each match of a precompiled expression.

::: warning
The guard is a conservative heuristic, not a guarantee against regular expression denial of service (ReDoS). It may reject valid, harmless expressions and does not detect every expensive expression. It does not impose a matching-time budget. Limit untrusted input sizes separately; consider a linear-time engine when accepting arbitrary patterns.
:::

The guard applies to schema matching keywords, not the `format: regex` syntax check.

### Custom Regex Engines {#custom-regex-engines}

Choose an engine explicitly to change regex semantics or the guard policy:

| Engine | Semantics | Default guard |
| --- | --- | --- |
| `RegexEngine.DEFAULT` | JDK | Enabled |
| `RegexEngine.JDK_ENGINE` | JDK | Disabled |
| `Ecma262RegexEngine.DEFAULT` | JDK with ECMA-262 compatibility adjustments | Enabled |
| `Ecma262RegexEngine.JDK_ENGINE` | JDK with ECMA-262 compatibility adjustments | Disabled |

The ECMA-262 adapter covers selected whitespace, control escapes and Unicode property aliases; it is not a complete ECMA-262 implementation. Explicit custom engines receive the original schema expressions, without implicit normalization or a guard. Engines must translate invalid expressions and unsupported syntax or flags to `RegexCompileException`, preserving the cause when available. Schema validation wraps this exception in `SchemaException` with schema diagnostics. Security-policy rejections use `RegexRejectedException`; unexpected implementation failures must not be reported as compilation failures.

For Runtime validation, configure the registry's engine:

```java
import org.sjf4j.schema.Ecma262RegexEngine;
import org.sjf4j.schema.PlanningOptions;
import org.sjf4j.schema.SchemaRegistry;

PlanningOptions planning = PlanningOptions.builder()
        .regexEngine(Ecma262RegexEngine.JDK_ENGINE)
        .build();
SchemaRegistry registry = new SchemaRegistry(planning);
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate(registry);
```

For CompiledValidator, declare one static engine field directly on the interface. It also applies to runtime fallback and referenced schemas:

```java
@CompiledValidator
public interface UserValidator {
    RegexEngine ENGINE = Ecma262RegexEngine.JDK_ENGINE;

    @ValidJsonSchema("{\"pattern\":\"^[a-z]+$\"}")
    boolean valid(String value);
}
```

These examples explicitly disable the default guard; use unguarded JDK engines only for trusted patterns. To attach a policy to an engine, use `guardedBy(RegexGuard.DEFAULT)` or supply a custom `RegexGuard` implementation. A custom guard must throw `RegexRejectedException` on rejection.

**Example: RE2/J.** [RE2/J](https://github.com/google/re2j) provides linear-time regular expression matching and can be integrated without changing SJF4J. Add the dependency to your application:

```kotlin
implementation("com.google.re2j:re2j:1.8")
```

The following excerpt shows the adapter's core implementation:

```java
public final class Re2jRegexEngine implements RegexEngine {
    @Override
    public Regex create(String expression, int flags) {
        final com.google.re2j.Pattern pattern;
        try {
            pattern = com.google.re2j.Pattern.compile(
                    expression, translateFlags(flags));
        } catch (com.google.re2j.PatternSyntaxException e) {
            throw new RegexCompileException(e.getMessage(), e);
        }

        return new Regex() {
            @Override
            public boolean matches(String input) {
                return pattern.matcher(input).matches();
            }

            @Override
            public boolean find(String input) {
                return pattern.matcher(input).find();
            }
        };
    }

    // See the complete example for translateFlags().
}
```

Replace the engine in either configuration example with `new Re2jRegexEngine()`. The adapter translates the JDK `CASE_INSENSITIVE`, `MULTILINE` and `DOTALL` flags and rejects other flags. RE2/J does not support backreferences or lookaround, and its dialect is not identical to JDK or ECMA-262. Unsupported expressions are reported instead of falling back to JDK. A guard may still be attached to limit expression complexity.

See the complete [RE2/J adapter](https://github.com/sjf4j-projects/sjf4j/blob/c679e221976c5b7ece3fb67ea11239628b15c139/sjf4j-testbench/src/test/java/org/sjf4j/testbench/regex/Re2jRegexEngine.java) and [integration tests](https://github.com/sjf4j-projects/sjf4j/blob/c679e221976c5b7ece3fb67ea11239628b15c139/sjf4j-testbench/src/test/java/org/sjf4j/testbench/regex/Re2jRegexEngineTest.java) in Testbench. RE2/J is not a production dependency of SJF4J.

## Compliance and Performance

SJF4J supports the JSON Schema **Draft 2020-12, 2019-09, and 7** dialects. Compatibility is exercised against the [official JSON Schema Test Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite). Independent compliance and comparison resources include [Bowtie](https://bowtie.report/) and [Creek Service](https://www.creekservice.org/json-schema-validation-comparison/).

Runtime validation operates directly on Java objects; Compiled validation can specialize repeated checks for stable schemas. Performance depends on the schema and input representation. See [JSON Schema Validation benchmarks](/docs/benchmarks#json-schema-validation) and the [full benchmark report](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema.md).

**API Reference (latest release):** [JsonSchema](https://javadoc.io/doc/org.sjf4j/sjf4j-schema/latest/org/sjf4j/schema/JsonSchema.html) · [SchemaPlan](https://javadoc.io/doc/org.sjf4j/sjf4j-schema/latest/org/sjf4j/schema/SchemaPlan.html) · [@CompiledValidator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/CompiledValidator.html) · [@ValidJsonSchema](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/ValidJsonSchema.html)
