package leo.task_planner;

import jakarta.annotation.PostConstruct;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/templates")
public class TemplateController {

    private final JsonMapper jsonMapper;
    private final Path templatesFile;

    public TemplateController(
            JsonMapper jsonMapper,
            @Value("${task-planner.templates-file:${user.dir}/data/templates.json}") String templatesFile) {
        this.jsonMapper = jsonMapper;
        this.templatesFile = Path.of(templatesFile);
    }

    @PostConstruct
    public void migrateTemplateIdsOnStartup() {
        readTemplates();
    }

    @GetMapping
    public List<TemplateSummary> listTemplates() {
        return readTemplates().stream().map(template -> new TemplateSummary(template.id(), template.name())).toList();
    }

    @GetMapping("/id/{id}")
    public TemplateRequest getTemplateById(@PathVariable String id) {
        return findTemplateById(id);
    }

    @PostMapping
    public synchronized ResponseEntity<TemplateRequest> createTemplate(@Valid @RequestBody TemplateRequest template) {
        String name = cleanName(template.name());
        List<TemplateRequest> templates = readTemplates();
        ensureNameAvailable(templates, name, null);
        TemplateRequest saved = new TemplateRequest(UUID.randomUUID().toString(), name, template.tasks(), template.startTime());
        templates.add(saved);
        writeTemplates(templates);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @PutMapping("/id/{id}")
    public synchronized void updateTemplateById(@PathVariable String id, @Valid @RequestBody TemplateRequest template) {
        List<TemplateRequest> templates = readTemplates();
        int index = findIndexById(templates, id);
        String name = cleanName(template.name());
        ensureNameAvailable(templates, name, id);
        templates.set(index, new TemplateRequest(id, name, template.tasks(), template.startTime()));
        writeTemplates(templates);
    }

    @DeleteMapping("/id/{id}")
    public synchronized void deleteTemplateById(@PathVariable String id) {
        List<TemplateRequest> templates = readTemplates();
        templates.remove(findIndexById(templates, id));
        writeTemplates(templates);
    }

    private TemplateRequest findTemplateById(String id) {
        return readTemplates().stream()
                .filter(template -> template.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Template not found"));
    }

    private int findIndexById(List<TemplateRequest> templates, String id) {
        for (int index = 0; index < templates.size(); index++) {
            if (templates.get(index).id().equals(id)) return index;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Template not found");
    }

    private void ensureNameAvailable(List<TemplateRequest> templates, String name, String exceptId) {
        if (templates.stream().anyMatch(existing -> !existing.id().equals(exceptId) && sameName(existing.name(), name))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A template with this name already exists");
        }
    }

    private String cleanName(String name) {
        String cleanName = name == null ? "" : name.trim();
        if (cleanName.isBlank() || cleanName.length() > 100 || cleanName.contains("/") || cleanName.contains("\\")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Template name is invalid");
        }
        return cleanName;
    }

    private boolean sameName(String left, String right) {
        return left.equalsIgnoreCase(right);
    }

    private synchronized List<TemplateRequest> readTemplates() {
        if (!Files.isRegularFile(templatesFile)) return new ArrayList<>();
        try {
            TemplateStore store = jsonMapper.readValue(templatesFile.toFile(), TemplateStore.class);
            if (store == null || store.templates() == null) return new ArrayList<>();
            List<TemplateRequest> templates = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            boolean migrated = false;
            for (TemplateRequest template : store.templates()) {
                String id = template.id();
                if (id == null || id.isBlank() || !ids.add(id)) {
                    id = UUID.randomUUID().toString();
                    ids.add(id);
                    migrated = true;
                }
                templates.add(new TemplateRequest(id, template.name(), template.tasks(), template.startTime()));
            }
            if (migrated) writeTemplates(templates);
            return templates;
        } catch (JacksonException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to load templates", exception);
        }
    }

    private synchronized void writeTemplates(List<TemplateRequest> templates) {
        try {
            Path parent = templatesFile.toAbsolutePath().getParent();
            if (parent != null) Files.createDirectories(parent);
            jsonMapper.writerWithDefaultPrettyPrinter().writeValue(templatesFile.toFile(), new TemplateStore(templates));
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save templates", exception);
        }
    }

    public record TemplateSummary(String id, String name) {
    }

    public record TemplateStore(List<TemplateRequest> templates) {
    }
}
