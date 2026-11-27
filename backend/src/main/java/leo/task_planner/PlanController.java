package leo.task_planner;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.ResponseEntity;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

@RestController
@RequestMapping("/api/plan")
public class PlanController {

    private final JsonMapper jsonMapper;
    private final Path planFile;

    public PlanController(
            JsonMapper jsonMapper,
            @Value("${task-planner.plan-file:${user.dir}/data/current-plan.json}") String planFile) {
        this.jsonMapper = jsonMapper;
        this.planFile = Path.of(planFile);
    }

    @PostMapping
    public void savePlan(@Valid @RequestBody PlanRequest plan) {
        try {
            Path parent = planFile.toAbsolutePath().getParent();
            if (parent != null) {
                Files.createDirectories(parent);
            }
            jsonMapper.writerWithDefaultPrettyPrinter().writeValue(planFile.toFile(), plan);
        } catch (IOException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save plan", exception);
        }
    }

    @GetMapping
    public ResponseEntity<PlanRequest> loadPlan() {
        if (!Files.isRegularFile(planFile)) {
            return ResponseEntity.notFound().build();
        }
        try {
            return ResponseEntity.ok(jsonMapper.readValue(planFile.toFile(), PlanRequest.class));
        } catch (JacksonException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to load plan", exception);
        }
    }

}
