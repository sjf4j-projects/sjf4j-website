---
title: "Validating"
description: "Validate Java objects against JSON Schema with Runtime and Compiled APIs, reusable schema plans and local schema resources."
---

# Validating

SJF4J validates Java objects directly against **JSON Schema**, without serializing them or building intermediate JSON trees. Use **Runtime Validation** for dynamically selected schemas and detailed results, or **Compiled Validation** for stable schemas and declared Java types. Add `sjf4j-schema` and, for Compiled Validation, `sjf4j-processor` on the annotation processor path. See [Installation](/docs/installation).

## Runtime Validation

### Validate a Java object {#getting-started}

Parse a schema, formulate a reusable `SchemaPlan`, and validate an ordinary Java object. For example, save this schema as `src/main/resources/schemas/user.json` for the annotation and Compiled examples later in this guide:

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

```java
public class User {
    public String name;
    public int age;
}

// schemaJson contains the JSON Schema above.
SchemaPlan plan = JsonSchema.fromJson(schemaJson).formulate();

User user = new User();
user.name = "Alice";
user.age = 18;

boolean valid = plan.isValid(user); // true
ValidationResult result = plan.validate(user);
plan.requireValid(user);
```

Create the plan once and reuse it for subsequent instances. The input is the Java representation of the data, not JSON text. Parse text with `Sjf4j.fromJson()` first if necessary.

## Validation Results

### Boolean and throwing validation

Choose the result you need:

| API | Default behavior |
| --- | --- |
| `isValid(value)` | Fail-fast boolean check, without collecting errors |
| `validate(value)` | Collect assertion errors in a ValidationResult |
| `requireValid(value)` | Fail-fast check; throw ValidationException on failure |

Use `isValid()` for a simple condition, `requireValid()` for an operation that must reject invalid input, and `validate()` when reporting errors to a caller.

```java
user.name = "";
try {
    plan.requireValid(user);
} catch (ValidationException e) {
    ValidationResult failure = e.getResult();
    System.out.println(failure.getLastError());
}
```

### Errors and annotations

A `ValidationResult` separates assertion errors from schema annotations. Error details include the failed keyword, the input location, and the schema location:

```java
user.name = "";
user.age = -1;
ValidationResult errors = plan.validate(user);

for (ValidationResult.Detail error : errors.getErrors()) {
    System.out.println(error.getKeyword() + ": "
            + error.getInstancePs().rootedPointerExpr()
            + " - " + error.getMessage());
    System.out.println(error.getAbsoluteKeywordLocation());
}
```

| Result accessor | Meaning |
| --- | --- |
| `isValid()` | Overall outcome |
| `count()` | Number of retained errors |
| `getErrors()` / `getLastError()` | Error list / last error or null |
| `getAnnotations()` | Collected schema annotations |

Each detail also exposes `getKeywordPs()` (schema keyword pointer), `getSchemaUri()` (resource URI), and `getAbsoluteKeywordLocation()` (absolute keyword location when available). Error locations identify the actual assertion rather than just the root document.

Annotation collection is opt-in. Use it to retrieve metadata such as `title`, `description`, `default`, and `examples` separately from assertion errors:

```java
user.name = "Alice";
user.age = 18;

ValidationOptions annotations = ValidationOptions.builder()
        .collectAnnotations(true)
        .build();

ValidationResult annotated = plan.validate(user, annotations);
for (ValidationResult.Detail detail : annotated.getAnnotations()) {
    System.out.println(detail.getKeyword() + ": " + detail.getAnnotation());
}
```

Annotations describe an instance or schema; `default` does not populate missing fields. Validation does not modify the input graph. Getters and custom extensions invoked during validation can still have side effects.

## Validating Java Models

The same plan can validate POJOs, records, Maps, Lists, JSON-oriented nodes, and supported [External Nodes](/docs/external-nodes). Use the JSON-facing property names defined by [Modeling](/docs/modeling).

```java
Map<String, Object> data = new HashMap<>();
data.put("name", "Alice");
data.put("age", 18);
boolean mapValid = plan.isValid(data); // true

JsonObject object = JsonObject.of("name", "Alice", "age", 18);
boolean objectValid = plan.isValid(object); // true
```

### Presence and null

A missing object member and a member explicitly set to null have different meanings. `required` checks presence, not the value's type:

```java
SchemaPlan presence = JsonSchema.fromJson(
        "{\"type\":\"object\",\"required\":[\"name\"]}").formulate();

presence.isValid(new JsonObject());             // false
presence.isValid(JsonObject.of("name", null));  // true
plan.isValid(JsonObject.of("name", null));      // false: name must be a string
plan.isValid(null);                             // false: root must be an object
```

Readable declared POJO properties are present even when their Java value is null. To validate whether a member was actually present in the original input, validate the parsed Map or JsonObject before binding it to a POJO. Object-only constraints do not reject non-object instances on their own; add `type: object` when the root must be an object.

### Logical values and numeric precision

Value Codecs expose their raw scalar representation to schema assertions, including configured property formats. For example, a date encoded as a string can be checked with a string schema. A logical value remains atomic even when its codec produces a Map or List; object and array keywords do not traverse that encoding. Validate the raw structure separately if structural validation is needed.

```java
SchemaPlan decimal = JsonSchema.fromJson(
        "{\"type\":\"number\",\"multipleOf\":0.01}").formulate();

decimal.isValid(new BigDecimal("12.34")); // true
decimal.isValid(new BigDecimal("12.345")); // false

Sjf4j exact = Sjf4j.builder().exactNumbers(true).build();
Object number = exact.fromJson("12.34");
decimal.isValid(number); // true
```

Schema JSON is parsed with exact numeric reads automatically. For input JSON, use `exactNumbers(true)` or an explicit `BigDecimal` target when decimal precision matters. Validation cannot recover precision lost before it receives the Java object. See [Binding](/docs/binding#numeric-precision).

## Schema Planning

Schema parsing and planning are separate operations. A `JsonSchema` is a parsed schema model; a `SchemaPlan` is the executable validation plan with resolved schema references and prepared assertions.

```java
JsonSchema schema = JsonSchema.fromJson(schemaJson);
SchemaPlan plan = schema.formulate();

// Reuse plan for each input.
boolean valid = plan.isValid(user);

SchemaPlan acceptAll = JsonSchema.fromJson("true").formulate();
SchemaPlan rejectAll = JsonSchema.fromJson("false").formulate();
```

Boolean schemas accept or reject every instance. Use `JsonSchema.fromJson(Reader)` to parse from a character stream, or `JsonSchema.fromNode(node)` for an already parsed schema representation:

```java
JsonSchema fileSchema;
try (Reader reader = Files.newBufferedReader(Paths.get("schemas/user.json"))) {
    fileSchema = JsonSchema.fromJson(reader);
}

JsonSchema objectSchema = JsonSchema.fromNode(
        JsonObject.of("type", "string", "minLength", 1));
```

A standalone `formulate()` works without an absolute `$id`. Use `formulate(registry)` to supply a reference catalog and planning options. It does not publish newly built plans into that registry; keep the returned plan or use the registry APIs below for shared cached plans. Do not mutate schema models after planning or indexing. Invalid schema definitions and unresolved references are configuration errors, not failed instance assertions.

## Schema Management

### Schema dialects

Runtime and Compiled Validation support these standard dialects:

| Dialect | `SchemaDialect` | Typical differences |
| --- | --- | --- |
| Draft 2020-12 | `DRAFT_2020_12` | `prefixItems`, `$dynamicRef` |
| Draft 2019-09 | `DRAFT_2019_09` | `$recursiveRef`, `unevaluatedProperties` |
| Draft 7 | `DRAFT_07` | Tuple `items` / `additionalItems`, `dependencies` |

Declare `$schema` in each document to select its dialect. Without a declaration, Runtime defaults to 2020-12 or the registry's configured default. Compiled Validation defaults to 2020-12.

```java
SchemaRegistry draft7 = new SchemaRegistry(SchemaDialect.DRAFT_07);
SchemaPlan legacy = JsonSchema.fromJson(
        "{\"type\":\"string\"}").formulate(draft7);

SchemaDialect dialect = legacy.dialect(); // DRAFT_07
```

Standard meta-schemas are available locally. A custom `$schema` URI must be resolvable when the planner needs its vocabulary; do not assume an arbitrary URI is automatically recognized as a dialect. To check a schema document against its meta-schema explicitly, resolve the standard meta-schema and validate the schema document as data:

```java
SchemaPlan meta = GlobalSchemas.resolve(
        URI.create("https://json-schema.org/draft/2020-12/schema"));
Object document = Sjf4j.builder().exactNumbers(true).build().fromJson(schemaJson);
meta.requireValid(document);
```

### Schema Registry

Use a `SchemaRegistry` to manage related schema resources under absolute URIs and reuse their plans. Registering a root compiles it immediately; indexing a root makes it available for later resolution. Index all mutually referenced documents before requesting a plan.

```java
SchemaRegistry registry = new SchemaRegistry();

URI commonUri = URI.create("https://example.org/common.json");
URI userUri = URI.create("https://example.org/user.json");

registry.index(commonUri, JsonSchema.fromJson(
        "{\"$defs\":{\"name\":{\"type\":\"string\",\"minLength\":1}}}"));

JsonSchema userSchema = JsonSchema.fromJson(
        "{\"type\":\"object\",\"properties\":{\"name\":"
        + "{\"$ref\":\"common.json#/$defs/name\"}},\"required\":[\"name\"]}");

SchemaPlan users = registry.register(userUri, userSchema);
SchemaPlan reused = registry.resolve(userUri); // cached plan
SchemaPlan name = registry.resolve(URI.create(
        "https://example.org/common.json#/$defs/name"));

name.isValid("Alice"); // true
```

| API | Behavior |
| --- | --- |
| `index(schema)` / `index(uri, schema)` | Make a root resource available; object schemas are planned lazily |
| `indexIfAbsent(uri, schema)` | Index only if neither URI mapping already exists locally |
| `register(schema)` / `register(uri, schema)` | Index and return a cached root plan, planning if needed |
| `resolve(uri)` | Find the resource or fragment, planning indexed resources as needed |
| `schema.formulate(registry)` | Build a standalone plan using the supplied catalog without publishing newly planned resources |

An indexed object document needs an absolute canonical URI or retrieval URI. A standalone boolean plan needs no URI; index boolean resources with a retrieval URI. Conflicting resource definitions are rejected. `resolve()` returns null for an unknown resource, but throws `SchemaException` for an unknown fragment in a known resource. Initialize the catalog before concurrent validation or planning; do not modify or replace indexed models. Multi-resource registration is not transactional.

### Schema Loader

`SchemaLoader.Local` reads UTF-8 schema documents from `classpath:` or `file:` URIs. Give it a directory base URI ending in `/`; relative directory URIs are resolved against the JVM working directory. Loading parses a whole document, not a selected fragment, and does not index it. Preserve the resolved retrieval URI when registering it.

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("classpath:/schemas/"));

URI uri = loader.resolve(URI.create("user.json"));
JsonSchema loaded = loader.load(uri);
if (loaded == null) {
    throw new IllegalStateException("Missing schema: " + uri);
}
SchemaRegistry registry = new SchemaRegistry();
SchemaPlan plan = registry.register(uri, loaded);
```

For several related files, load and index them first, then resolve the entry schema. This works whether a document declares its own absolute `$id` or relies on the retrieval URI:

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("schemas/"));
SchemaRegistry registry = new SchemaRegistry();

for (String file : Arrays.asList("common.json", "user.json")) {
    URI uri = loader.resolve(URI.create(file));
    JsonSchema schema = loader.load(uri);
    if (schema == null) {
        throw new IllegalStateException("Missing schema: " + uri);
    }
    registry.index(uri, schema);
}

SchemaPlan plan = registry.resolve(loader.resolve(URI.create("user.json")));
```

For a directory tree, enumerate its JSON files with ordinary Java file APIs and apply the same loading/indexing sequence. A loader returns null for a missing document; unsupported URI schemes and read failures are errors. `SchemaRegistry` does not automatically call the loader for missing references. Custom loaders can implement `SchemaLoader` for other trusted sources; resolve and index dependencies before planning.

### Global Schemas

Use `GlobalSchemas` for shared application schemas, such as common identifiers reused by independent validators. Built-in JSON Schema meta-schemas are already available through this catalog.

```java
GlobalSchemas.index(JsonSchema.fromJson(
        "{\"$id\":\"https://example.org/shared/id\","
        + "\"type\":\"string\",\"minLength\":1}"));

SchemaPlan shared = GlobalSchemas.resolve(
        URI.create("https://example.org/shared/id"));

SchemaPlan local = JsonSchema.fromJson(
        "{\"$ref\":\"https://example.org/shared/id\"}").formulate();
local.isValid("A-42"); // true
```

Local registry resources take precedence over global resources during local reference resolution. Global plans are planned lazily and reused across registries, with their own default planning configuration; their static references can only target global resources. A global plan does not inherit local dialect, regex, or resource-limit settings. Index global resources at application startup and use a local registry for application-specific definitions or planning policies. Do not register changing or request-specific definitions globally.

## Schema References

### Local references

Use `$defs` for reusable subschemas inside a document, and `$ref` with a JSON Pointer or a named anchor to select them:

```json
{
  "$id": "https://example.org/order.json",
  "$defs": {
    "id": { "$anchor": "identifier", "type": "string", "minLength": 1 }
  },
  "type": "object",
  "properties": {
    "orderId": { "$ref": "#/$defs/id" },
    "customerId": { "$ref": "#identifier" }
  },
  "required": ["orderId", "customerId"]
}
```

Both references select the same subschema. In Draft 7, use `definitions` for reusable definitions. Recursive references and dialect-specific dynamic references are supported. Fragment targets must be recognized subschemas, not arbitrary data stored under unknown keywords.

### External references

The retrieval URI identifies where a document was loaded or indexed. `$id` sets its canonical identity and base for relative references. If a document has a relative `$id`, it is resolved against the retrieval URI. A nested `$id` introduces a separate schema resource with its own reference base.

```java
URI retrieval = URI.create("classpath:/schemas/common.json");
URI canonical = URI.create("https://example.org/common.json");

SchemaRegistry registry = new SchemaRegistry();
registry.index(retrieval, JsonSchema.fromJson(
        "{\"$id\":\"https://example.org/common.json\","
        + "\"type\":\"string\"}"));

SchemaPlan a = registry.resolve(retrieval);
SchemaPlan b = registry.resolve(canonical); // same resource
```

Use canonical IDs in references when appropriate. A URI such as `https://example.org/common.json` is an identifier; SJF4J does not automatically fetch schemas over HTTP. Preload the referenced document under its URI. A reference to a missing resource or fragment fails during planning.

### External schema mappings

An offline catalog can also be represented by a JSON object whose keys are absolute retrieval URIs without fragments and whose values are object or boolean schema documents. For example, save this as `src/main/resources/schemas/external.json`:

```json
{
  "https://example.org/common": { "type": "string", "minLength": 1 },
  "https://example.org/always": true
}
```

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("classpath:/schemas/"));
SchemaRegistry registry = new SchemaRegistry();

loader.loadExternalSchemas("", "external.json").forEach(registry::index);

SchemaPlan plan = JsonSchema.fromJson(
        "{\"$ref\":\"https://example.org/common\"}").formulate(registry);
```

Use `SchemaLoader.parseExternalSchemas(json)` to parse an inline map directly. The same mapping format is used by the annotation APIs described below.

## Validation Options

Configure execution per validation call. `ValidationOptions` is immutable and reusable; it does not change the schema or its registry.

```java
ValidationOptions options = ValidationOptions.builder()
        .failFast(false)
        .strictFormat(true)
        .collectAnnotations(false)
        .maxErrors(10)
        .build();

ValidationResult result = plan.validate(user, options);
boolean valid = plan.isValid(user, options);
plan.requireValid(user, options);
```

| Option | Builder default | Effect |
| --- | --- | --- |
| `failFast` | false | Stop after an assertion failure |
| `strictFormat` | false | Enforce supported format assertions |
| `collectAnnotations` | false | Collect schema annotations |
| `maxEvaluations` | 0 | Bound evaluation work |
| `maxEvaluationDepth` | 0 | Bound evaluation depth |
| `maxErrors` | 0 | Limit collected errors |

The options overloads use the supplied fail-fast setting, even for `isValid()` and `requireValid()`. Boolean-only validation does not retain error details or use `maxErrors`. See [Security & Resource Limits](#security-resource-limits) for planning and execution limits.

### Format assertions

For ordinary schemas, `format` is annotation-only by default in `SchemaPlan` and Compiled Validation. Enable strict format checking when a string's format is a requirement:

```java
SchemaPlan email = JsonSchema.fromJson(
        "{\"type\":\"string\",\"format\":\"email\"}").formulate();

email.isValid("not-an-email");       // true
email.isValid("not-an-email", true); // false
email.isValid("alice@example.org", true); // true
```

A schema using the 2020-12 format-assertion vocabulary can require assertions independently of this option. `SchemaValidator` uses strict format checking by default, unlike `SchemaPlan`. Format checks do not replace an explicit type constraint.

## Annotation-Based Validation

### Schema binding

Use `@ValidJsonSchema` on a Java type when a schema belongs to the model itself. `SchemaValidator` resolves and caches its plans; create one validator for repeated calls:

```java
@ValidJsonSchema(ref = "classpath:/schemas/user.json")
public class AnnotatedUser {
    public String name;
    public int age;
}

SchemaValidator validator = new SchemaValidator();
AnnotatedUser user = new AnnotatedUser();
user.name = "Alice";
user.age = 18;

ValidationResult result = validator.validate(user);
validator.requireValid(user);
```

For small schemas, embed the schema directly. With no `value` or `ref`, the default directory is `classpath:/json-schemas/`; lookup tries `ClassName.json` then `snake_case.json`.

```java
@ValidJsonSchema("{\"type\":\"object\",\"required\":[\"id\"]}")
public class Entity {
    public String id;
}

@ValidJsonSchema // json-schemas/Product.json or product.json
public class Product {
    public String name;
}
```

Inline `value` takes precedence over `ref`. Annotated superclasses are also validated, in parent-to-child order. The facade returns the first failing plan's fail-fast result; null roots and types without any applicable type annotation are accepted. To enforce a non-null root or aggregate diagnostics, use an explicit `SchemaPlan`.

### Configure a validator

```java
SchemaLoader.Local loader = new SchemaLoader.Local(
        URI.create("classpath:/schemas/"));
SchemaRegistry registry = new SchemaRegistry();

SchemaValidator validator = new SchemaValidator(loader, registry, false);
SchemaPlan preloaded = validator.load("user.json");
```

Supply a custom loader to change the base directory or schema source, a registry to provide references and planning options, and the final boolean to select strict format checks. A null registry creates a new one. `load(ref)` resolves and caches a plan before the first validation; it returns null when the requested local schema cannot be found.

### Annotation external schemas

Supply external documents per annotation with `externalSchemas` (inline JSON mapping) or `externalSchemasRef` (a mapping file). Both Runtime and Compiled annotations use the same format:

```java
@ValidJsonSchema(
        value = "{\"type\":\"object\",\"properties\":{\"id\":"
                + "{\"$ref\":\"https://example.org/common\"}}}",
        externalSchemas = "{\"https://example.org/common\":{\"type\":\"string\"}}")
public class Item {
    public String id;
}
```

```java
@ValidJsonSchema(
        ref = "classpath:/schemas/item.json",
        externalSchemasRef = "classpath:/schemas/external.json")
public class StoredItem {
    public String id;
}
```

Save the following as `src/main/resources/schemas/item.json`, referring to the previously shown external mapping:

```json
{
  "type": "object",
  "properties": {
    "id": { "$ref": "https://example.org/common" }
  }
}
```

Inline mappings take precedence over mapping files. Mappings belong to the individual schema binding, not the global catalog; two bindings can use different documents at the same URI. For Compiled Validation, keep the mapping and referenced files available to annotation processing and, when fallback is used, at runtime.

## Compiled Validation

### Method signatures

`@CompiledValidator` generates Java validation code during annotation processing. The same schema and Java model can be used for a boolean check or a throwing check:

```java
@CompiledValidator
public interface UserValidator {
    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    boolean isValid(User user);

    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    void requireValid(User user, boolean strictFormat);
}

UserValidator validator = CompiledInstances.create(UserValidator.class);
boolean valid = validator.isValid(user);
validator.requireValid(user, true);
```

The generated implementation is `UserValidator_Impl`. Reuse its instance.

| Return type | Behavior |
| --- | --- |
| `boolean` | Fail-fast boolean check |
| `void` | Throw ValidationException on failure |
| `ValidationResult` | Collect diagnostics through Runtime; requires `fallback = true` |

Each abstract method accepts one input value and optionally a second primitive `boolean strictFormat`. The default format mode is non-strict when that argument is omitted. Extra arguments and unresolved type variables are not supported. A null root is validated as JSON null, unlike the annotation-only `SchemaValidator` facade.

### Selecting a schema

Choose a schema on the method, the value parameter, or the declared Java type. Method annotations override parameter annotations, which override type annotations. Type bindings include annotated superclasses.

```java
@CompiledValidator
public interface Checks {
    boolean validUser(AnnotatedUser user);

    boolean validName(
            @ValidJsonSchema("{\"type\":\"string\",\"minLength\":1}")
            String name);

    @ValidJsonSchema("{\"type\":\"integer\",\"minimum\":0}")
    boolean validAge(int age);
}
```

The same inline schema, URI reference, filename convention and external mapping options apply. Track schema files as build inputs: changes to schema resources may not automatically rerun Java annotation processing. Perform a clean rebuild if necessary.

### Supported constraints

Common JSON Schema features can be generated directly for the supported Java models:

| Feature | Examples |
| --- | --- |
| Type and literals | Boolean schemas, `type`, scalar `enum` and `const` |
| Strings and numbers | Length, `pattern`, `format`, bounds, `multipleOf` |
| Objects | `properties`, `required`, `additionalProperties`, dependent constraints |
| Arrays | `items`, tuple validation, `contains`, `uniqueItems`, length constraints |
| Composition | `allOf`, `anyOf`, `oneOf`, `not`, `if/then/else` |
| References | Static references, anchors and supported recursive/dynamic references |

Direct compilation depends on the complete schema and input model. A supported keyword in isolation does not guarantee every combination can be generated. For example, complex cross-schema `unevaluated*` constraints may need Runtime validation.

### Compilation and fallback

`fallback = false` is the default. Unsupported direct validation produces a compile-time diagnostic. Set `fallback = true` when Runtime evaluation is acceptable or when full error details are required:

```java
@CompiledValidator(fallback = true)
public interface UserDiagnostics {
    @ValidJsonSchema(ref = "classpath:/schemas/user.json")
    ValidationResult validate(User user);
}

UserDiagnostics diagnostics = CompiledInstances.create(UserDiagnostics.class);
ValidationResult result = diagnostics.validate(user);
```

If a method needs fallback, its complete validation uses Runtime rather than only delegating individual constraints. Invalid signatures, missing schema resources and invalid schema declarations are errors even when fallback is enabled. Keep referenced resources available at runtime for fallback methods. Fully generated methods do not need to load the schema documents again. See [Compiled APIs](/docs/compiled) and the [CompiledValidator reference](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/compiled/compiled-validator.md) for compilation boundaries.

### Custom extensions

Compiled validators discover ValueCodec, ExternalNode and RegexEngine fields on their interface or superinterfaces. For example, validate a domain identifier using its string representation:

```java
public class OrderId {
    public final String value;

    public OrderId(String value) {
        this.value = value;
    }
}

@CompiledValidator
public interface OrderIdValidator {
    ValueCodec<OrderId, String> CODEC =
            new ValueCodec.SimpleValueCodec<>(
                    OrderId.class, String.class,
                    id -> id.value, OrderId::new);

    @ValidJsonSchema("{\"type\":\"string\",\"minLength\":1}")
    boolean isValid(OrderId id);
}

OrderIdValidator ids = CompiledInstances.create(OrderIdValidator.class);
ids.isValid(new OrderId("A-42")); // true
```

Extension fields can also be inherited from a shared interface. Local codecs and adapters are not globally registered; register them separately when Runtime resolution is needed. See [Compiled APIs](/docs/compiled#extension-scope), [Value Codecs](/docs/value-codecs), and [External Nodes](/docs/external-nodes). Regex engine selection is described below.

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

## Regex Safety {#regex-safety}

Schema `pattern` and `patternProperties` use `Ecma262RegexEngine.DEFAULT` by default, with ECMA-262 compatibility adjustments and `RegexGuard.DEFAULT`. The guard checks the original expression before normalization and compilation.

| Check | Default policy |
| --- | --- |
| Expression length | At most 4096 UTF-16 code units |
| Group nesting | At most 32 levels |
| Numeric repetition bounds | At most 10000, including `{n}`, `{n,m}` and `{n,}` |
| Nested unbounded repetitions | Reject nested unbounded quantifiers, e.g. `(a+)+` |
| Adjacent unbounded repetitions | Reject adjacent unbounded repetitions of the same simple atom, e.g. `.*.*` or `a*a+` |

Rejections throw `RegexRejectedException`, not an assertion failure. Patterns are compiled during Runtime planning or generated-class initialization; default-engine patterns are also checked during annotation processing. No guard checks are added to matching.

::: warning
The guard is heuristic: it may reject safe patterns and miss expensive ones. It provides neither complete ReDoS protection nor a matching-time budget. Limit input sizes separately and consider a linear-time engine for untrusted patterns.
:::

The guard applies to schema matching keywords, not the `format: regex` syntax check.

## Custom Regex Engines {#custom-regex-engines}

| Engine | Semantics | Default guard |
| --- | --- | --- |
| `RegexEngine.DEFAULT` | JDK | Enabled |
| `RegexEngine.JDK_ENGINE` | JDK | Disabled |
| `Ecma262RegexEngine.DEFAULT` | JDK with ECMA-262 compatibility adjustments | Enabled |
| `Ecma262RegexEngine.JDK_ENGINE` | JDK with ECMA-262 compatibility adjustments | Disabled |

The ECMA-262 adapter handles selected whitespace, control escapes and Unicode property aliases, not the full specification. Custom engines receive original expressions without implicit normalization or guards.

Engines must report invalid or unsupported expressions and flags via `RegexCompileException` (preserve the cause), which Schema wraps in `SchemaException`. Use `RegexRejectedException` for security rejections; do not translate unexpected failures into compilation errors.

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

For CompiledValidator, declare one static engine field on the interface or a superinterface. It also applies to runtime fallback and referenced schemas planned in that validator's environment:

```java
@CompiledValidator
public interface RegexValidator {
    RegexEngine ENGINE = Ecma262RegexEngine.JDK_ENGINE;

    @ValidJsonSchema("{\"pattern\":\"^[a-z]+$\"}")
    boolean valid(String value);
}
```

Use unguarded JDK engines only for trusted patterns. Attach `guardedBy(RegexGuard.DEFAULT)` or a custom `RegexGuard`, which must throw `RegexRejectedException` on rejection.

**Example: RE2/J.** [RE2/J](https://github.com/google/re2j) provides linear-time regex matching. Add it to your application:

```kotlin
implementation("com.google.re2j:re2j:1.8")
```

```java
import com.google.re2j.Pattern;
import com.google.re2j.PatternSyntaxException;
import org.sjf4j.exception.RegexCompileException;
import org.sjf4j.regex.Regex;
import org.sjf4j.regex.RegexEngine;

/** Example adapter for RE2/J's regex dialect; not a complete ECMA-262 engine. */
public final class Re2jRegexEngine implements RegexEngine {

    @Override
    public Regex create(String expression, int flags) {
        int translated = translateFlags(flags);
        final Pattern pattern;
        try {
            pattern = Pattern.compile(expression, translated);
        } catch (PatternSyntaxException e) {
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

    private static int translateFlags(int flags) {
        int supported = java.util.regex.Pattern.CASE_INSENSITIVE
                | java.util.regex.Pattern.MULTILINE | java.util.regex.Pattern.DOTALL;
        if ((flags & ~supported) != 0) {
            throw new RegexCompileException("Unsupported regex flags: " + (flags & ~supported));
        }
        int translated = 0;
        if ((flags & java.util.regex.Pattern.CASE_INSENSITIVE) != 0)
            translated |= Pattern.CASE_INSENSITIVE;
        if ((flags & java.util.regex.Pattern.MULTILINE) != 0)
            translated |= Pattern.MULTILINE;
        if ((flags & java.util.regex.Pattern.DOTALL) != 0)
            translated |= Pattern.DOTALL;
        return translated;
    }
}
```

Use `new Re2jRegexEngine()` in either configuration above. The adapter translates `CASE_INSENSITIVE`, `MULTILINE` and `DOTALL`, rejecting other flags. RE2/J lacks backreferences and lookaround and differs from JDK and ECMA-262; unsupported syntax never falls back to JDK.

See the complete [RE2/J adapter](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-testbench/src/test/java/org/sjf4j/testbench/regex/Re2jRegexEngine.java) and [integration tests](https://github.com/sjf4j-projects/sjf4j/blob/main/sjf4j-testbench/src/test/java/org/sjf4j/testbench/regex/Re2jRegexEngineTest.java) in Testbench. RE2/J is not a production dependency of SJF4J.

## Compliance and Performance

SJF4J supports the JSON Schema **Draft 2020-12, 2019-09, and 7** dialects. Compatibility is exercised against the [official JSON Schema Test Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite). Independent compliance and comparison resources include [Bowtie](https://bowtie.report/) and [Creek Service](https://www.creekservice.org/json-schema-validation-comparison/).

Runtime validation operates directly on Java objects; Compiled validation can specialize repeated checks for stable schemas. Performance depends on the schema and input representation. See [JSON Schema Validation benchmarks](/docs/benchmarks#json-schema-validation) and the [full benchmark report](https://github.com/sjf4j-projects/sjf4j/blob/main/docs/performance/schema-benchmark.md).

**API Reference (latest release):** [JsonSchema](https://javadoc.io/doc/org.sjf4j/sjf4j-schema/latest/org/sjf4j/schema/JsonSchema.html) · [SchemaPlan](https://javadoc.io/doc/org.sjf4j/sjf4j-schema/latest/org/sjf4j/schema/SchemaPlan.html) · [@CompiledValidator](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/CompiledValidator.html) · [@ValidJsonSchema](https://javadoc.io/doc/org.sjf4j/sjf4j-core/latest/org/sjf4j/annotation/schema/ValidJsonSchema.html)
