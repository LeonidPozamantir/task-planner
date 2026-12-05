package leo.task_planner;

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
import java.util.List;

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

    @GetMapping
    public List<String> listTemplates() {
        return readTemplates().stream().map(TemplateRequest::name).toList();
    }

    @GetMapping("/{name}")
    public TemplateRequest getTemplate(@PathVariable String name) {
        return findTemplate(name);
    }

    @PostMapping
    public synchronized ResponseEntity<Void> createTemplate(@Valid @RequestBody TemplateRequest template) {
        String name = cleanName(template.name());
        List<TemplateRequest> templates = readTemplates();
        if (templates.stream().anyMatch(existing -> sameName(existing.name(), name))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A template with this name already exists");
        }
        templates.add(new TemplateRequest(name, template.tasks(), template.startTime()));
        writeTemplates(templates);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @PutMapping("/{name}")
    public synchronized void updateTemplate(@PathVariable String name, @Valid @RequestBody TemplateRequest template) {
        String cleanPathName = cleanName(name);
        String cleanBodyName = cleanName(template.name());
        if (!sameName(cleanPathName, cleanBodyName)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Template name must match the URL");
        }
        List<TemplateRequest> templates = readTemplates();
        int index = findIndex(templates, cleanPathName);
        templates.set(index, new TemplateRequest(cleanPathName, template.tasks(), template.startTime()));
        writeTemplates(templates);
    }

    @DeleteMapping("/{name}")
    public synchronized void deleteTemplate(@PathVariable String name) {
        String cleanName = cleanName(name);
        List<TemplateRequest> templates = readTemplates();
        int index = findIndex(templates, cleanName);
        templates.remove(index);
        writeTemplates(templates);
    }

    private TemplateRequest findTemplate(String name) {
        String cleanName = cleanName(name);
        return readTemplates().stream()
                .filter(template -> sameName(template.name(), cleanName))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Template not found"));
    }

    private int findIndex(List<TemplateRequest> templates, String name) {
        for (int index = 0; index < templates.size(); index++) {
            if (sameName(templates.get(index).name(), name)) return index;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Template not found");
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
            return new ArrayList<>(store.templates());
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

    public record TemplateStore(List<TemplateRequest> templates) {
    }
}
