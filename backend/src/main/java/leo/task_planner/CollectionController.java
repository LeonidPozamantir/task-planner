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
@RequestMapping("/api/collections")
public class CollectionController {

    private final JsonMapper jsonMapper;
    private final Path collectionsFile;
    private final Path planFile;

    public CollectionController(
            JsonMapper jsonMapper,
            @Value("${task-planner.collections-file:${user.dir}/data/collections.json}") String collectionsFile,
            @Value("${task-planner.plan-file:${user.dir}/data/current-plan.json}") String planFile) {
        this.jsonMapper = jsonMapper;
        this.collectionsFile = Path.of(collectionsFile);
        this.planFile = Path.of(planFile);
    }

    @PostConstruct
    public void migrateCollectionIdsOnStartup() {
        readCollections();
    }

    @GetMapping
    public List<CollectionSummary> listCollections() {
        return readCollections().stream().map(collection -> new CollectionSummary(collection.id(), collection.name())).toList();
    }

    @GetMapping("/id/{id}")
    public CollectionRequest getCollectionById(@PathVariable String id) {
        return findCollectionById(id);
    }

    @PostMapping
    public synchronized ResponseEntity<CollectionRequest> createCollection(@Valid @RequestBody CollectionRequest collection) {
        String name = cleanName(collection.name());
        List<CollectionRequest> collections = readCollections();
        ensureNameAvailable(collections, name, null);
        CollectionRequest saved = new CollectionRequest(UUID.randomUUID().toString(), name, collection.tasks());
        collections.add(saved);
        writeCollections(collections);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @PutMapping("/id/{id}")
    public synchronized void updateCollectionById(@PathVariable String id, @Valid @RequestBody CollectionRequest collection) {
        List<CollectionRequest> collections = readCollections();
        int index = findIndexById(collections, id);
        String name = cleanName(collection.name());
        ensureNameAvailable(collections, name, id);
        collections.set(index, new CollectionRequest(id, name, collection.tasks()));
        writeCollections(collections);
    }

    @DeleteMapping("/id/{id}")
    public synchronized void deleteCollectionById(@PathVariable String id) {
        List<CollectionRequest> collections = readCollections();
        collections.remove(findIndexById(collections, id));
        writeCollections(collections);
    }

    @PostMapping("/move")
    public synchronized void moveBetweenCollections(@Valid @RequestBody MoveCollectionTaskRequest request) {
        if (request.sourceCollectionId().equals(request.targetCollectionId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a different collection");
        }

        List<CollectionRequest> collections = readCollections();
        int sourceIndex = findIndexById(collections, request.sourceCollectionId());
        int targetIndex = findIndexById(collections, request.targetCollectionId());
        CollectionRequest source = collections.get(sourceIndex);
        CollectionRequest target = collections.get(targetIndex);
        List<TemplateTaskRequest> sourceTasks = new ArrayList<>(source.tasks());
        int taskIndex = findTaskIndex(sourceTasks, request.taskId());
        TemplateTaskRequest task = sourceTasks.remove(taskIndex);
        List<TemplateTaskRequest> targetTasks = new ArrayList<>(target.tasks());
        if (targetTasks.stream().anyMatch(existing -> existing.id().equals(task.id()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The task already exists in the target collection");
        }
        targetTasks.add(task);
        collections.set(sourceIndex, new CollectionRequest(source.id(), source.name(), sourceTasks));
        collections.set(targetIndex, new CollectionRequest(target.id(), target.name(), targetTasks));
        writeCollections(collections);
    }

    @PostMapping("/id/{collectionId}/tasks/{taskId}/move-from-plan")
    public synchronized void moveFromPlan(
            @PathVariable String collectionId,
            @PathVariable long taskId,
            @Valid @RequestBody PlanRequest currentPlan) {
        List<CollectionRequest> collections = readCollections();
        int collectionIndex = findIndexById(collections, collectionId);
        CollectionRequest collection = collections.get(collectionIndex);
        List<TemplateTaskRequest> collectionTasks = new ArrayList<>(collection.tasks());
        if (collectionTasks.stream().anyMatch(task -> task.id() == taskId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The task already exists in this collection");
        }

        List<TaskRequest> planTasks = new ArrayList<>(currentPlan.tasks());
        int planTaskIndex = -1;
        for (int index = 0; index < planTasks.size(); index++) {
            if (planTasks.get(index).id() == taskId) {
                planTaskIndex = index;
                break;
            }
        }
        if (planTaskIndex < 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Task not found in the current plan");
        }
        TaskRequest planTask = planTasks.remove(planTaskIndex);
        collectionTasks.add(new TemplateTaskRequest(planTask.id(), planTask.title(), planTask.plannedTime()));
        collections.set(collectionIndex, new CollectionRequest(collection.id(), collection.name(), collectionTasks));

        writePlan(new PlanRequest(planTasks, currentPlan.startTime()));
        writeCollections(collections);
    }

    private CollectionRequest findCollectionById(String id) {
        return readCollections().stream()
                .filter(collection -> collection.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Collection not found"));
    }

    private int findIndexById(List<CollectionRequest> collections, String id) {
        for (int index = 0; index < collections.size(); index++) {
            if (collections.get(index).id().equals(id)) return index;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Collection not found");
    }

    private int findTaskIndex(List<TemplateTaskRequest> tasks, long taskId) {
        for (int index = 0; index < tasks.size(); index++) {
            if (tasks.get(index).id() == taskId) return index;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Task not found in the source collection");
    }

    private void ensureNameAvailable(List<CollectionRequest> collections, String name, String exceptId) {
        if (collections.stream().anyMatch(existing -> !existing.id().equals(exceptId) && sameName(existing.name(), name))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A collection with this name already exists");
        }
    }

    private String cleanName(String name) {
        String cleanName = name == null ? "" : name.trim();
        if (cleanName.isBlank() || cleanName.length() > 100 || cleanName.contains("/") || cleanName.contains("\\")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Collection name is invalid");
        }
        return cleanName;
    }

    private boolean sameName(String left, String right) {
        return left.equalsIgnoreCase(right);
    }

    private synchronized List<CollectionRequest> readCollections() {
        if (!Files.isRegularFile(collectionsFile)) return new ArrayList<>();
        try {
            CollectionStore store = jsonMapper.readValue(collectionsFile.toFile(), CollectionStore.class);
            if (store == null || store.collections() == null) return new ArrayList<>();
            List<CollectionRequest> collections = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            boolean migrated = false;
            for (CollectionRequest collection : store.collections()) {
                String id = collection.id();
                if (id == null || id.isBlank() || !ids.add(id)) {
                    id = UUID.randomUUID().toString();
                    ids.add(id);
                    migrated = true;
                }
                collections.add(new CollectionRequest(id, collection.name(), collection.tasks()));
            }
            if (migrated) writeCollections(collections);
            return collections;
        } catch (JacksonException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to load collections", exception);
        }
    }

    private synchronized void writeCollections(List<CollectionRequest> collections) {
        try {
            Path parent = collectionsFile.toAbsolutePath().getParent();
            if (parent != null) Files.createDirectories(parent);
            jsonMapper.writerWithDefaultPrettyPrinter().writeValue(collectionsFile.toFile(), new CollectionStore(collections));
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save collections", exception);
        }
    }

    private void writePlan(PlanRequest plan) {
        try {
            Path parent = planFile.toAbsolutePath().getParent();
            if (parent != null) Files.createDirectories(parent);
            jsonMapper.writerWithDefaultPrettyPrinter().writeValue(planFile.toFile(), plan);
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save current plan", exception);
        }
    }

    public record CollectionSummary(String id, String name) {
    }

    public record CollectionStore(List<CollectionRequest> collections) {
    }
}
