package leo.task_planner;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record CollectionRequest(
        String id,
        @NotBlank @Size(max = 100) String name,
        @NotNull List<@NotNull @Valid TemplateTaskRequest> tasks) {
}
