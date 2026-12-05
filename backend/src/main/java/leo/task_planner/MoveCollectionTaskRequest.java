package leo.task_planner;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record MoveCollectionTaskRequest(
        @NotBlank String sourceCollectionId,
        @NotBlank String targetCollectionId,
        @NotNull @Positive Long taskId) {
}
