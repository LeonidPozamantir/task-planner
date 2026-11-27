package leo.task_planner;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record PlanRequest(@NotNull List<@NotNull @Valid TaskRequest> tasks) {
}
