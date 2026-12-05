package leo.task_planner;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record PlanRequest(
        @NotNull List<@NotNull @Valid TaskRequest> tasks,
        @Min(0) @Max(1439) Integer startTime) {
}
