package com.callmebaby.interest.catalog;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;

class InterestCatalogContractTest {

    private static final Pattern CATALOG_ROW = Pattern.compile(
            "\\('((?:''|[^'])*)', '((?:''|[^'])*)', TRUE, TRUE\\)"
    );
    private static final Path BACKEND_DIR = findBackendDirectory();
    private static final Path CATALOG_PATH = BACKEND_DIR.resolve(
            "../AI/interest/interest_catalog_v1.json"
    ).normalize();
    private static final Path MIGRATION_PATH = BACKEND_DIR.resolve(
            "src/main/resources/db/migration/V4__seed_interest_catalog_v1.sql"
    );

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void backendSeedMatchesAiCatalogV1() throws Exception {
        JsonNode catalog = objectMapper.readTree(CATALOG_PATH.toFile());
        String migration = Files.readString(MIGRATION_PATH, StandardCharsets.UTF_8);

        assertThat(catalog.path("version").asText()).isEqualTo("1.1.0");
        assertThat(catalog.path("databaseDefaults").path("isDefault").asBoolean()).isTrue();
        assertThat(catalog.path("databaseDefaults").path("isActive").asBoolean()).isTrue();

        Map<String, String> categoryNamesByCode = new LinkedHashMap<>();
        catalog.path("categories").forEach(category ->
                categoryNamesByCode.put(category.path("code").asText(), category.path("name").asText())
        );

        Map<String, String> expectedInterests = new LinkedHashMap<>();
        catalog.path("interests").forEach(interest -> {
            assertThat(interest.path("realtimeName").asText()).isNotBlank();
            expectedInterests.put(
                    interest.path("name").asText(),
                    categoryNamesByCode.get(interest.path("category").asText())
            );
        });

        Map<String, String> seededInterests = new LinkedHashMap<>();
        Matcher matcher = CATALOG_ROW.matcher(migration);
        while (matcher.find()) {
            seededInterests.put(unescapeSql(matcher.group(1)), unescapeSql(matcher.group(2)));
        }

        assertThat(categoryNamesByCode).hasSize(10);
        assertThat(expectedInterests).hasSize(51);
        assertThat(seededInterests).containsExactlyEntriesOf(expectedInterests);
    }

    @Test
    void migrationSeedsAllInterestsAndCanBeReapplied() throws Exception {
        String url = "jdbc:h2:mem:interest-catalog;MODE=MySQL;DB_CLOSE_DELAY=-1";
        try (Connection connection = DriverManager.getConnection(url, "sa", "");
             Statement statement = connection.createStatement()) {
            statement.execute("""
                    CREATE TABLE interests (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        interest_name VARCHAR(100) NOT NULL UNIQUE,
                        category VARCHAR(100),
                        is_default BOOLEAN NOT NULL DEFAULT FALSE,
                        is_active BOOLEAN NOT NULL DEFAULT TRUE
                    )
                    """);

            ScriptUtils.executeSqlScript(connection, new FileSystemResource(MIGRATION_PATH));
            ScriptUtils.executeSqlScript(connection, new FileSystemResource(MIGRATION_PATH));

            try (ResultSet result = statement.executeQuery("""
                    SELECT COUNT(*) AS interest_count,
                           COUNT(DISTINCT category) AS category_count,
                           SUM(CASE WHEN is_default AND is_active THEN 1 ELSE 0 END) AS enabled_count
                    FROM interests
                    """)) {
                assertThat(result.next()).isTrue();
                assertThat(result.getInt("interest_count")).isEqualTo(51);
                assertThat(result.getInt("category_count")).isEqualTo(10);
                assertThat(result.getInt("enabled_count")).isEqualTo(51);
            }
        }
    }

    private static Path findBackendDirectory() {
        Path workingDirectory = Path.of("").toAbsolutePath().normalize();
        if (Files.isDirectory(workingDirectory.resolve("src/main/resources/db/migration"))) {
            return workingDirectory;
        }

        Path nestedBackend = workingDirectory.resolve("Backend");
        if (Files.isDirectory(nestedBackend.resolve("src/main/resources/db/migration"))) {
            return nestedBackend;
        }

        throw new IllegalStateException("Backend directory could not be located from " + workingDirectory);
    }

    private static String unescapeSql(String value) {
        return value.replace("''", "'");
    }
}
