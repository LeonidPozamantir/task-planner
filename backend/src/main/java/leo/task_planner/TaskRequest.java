package leo.task_planner;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record TaskRequest(
        @NotNull @Positive Long id,
        @NotBlank @Size(max = 500) String title,
        @NotNull @Min(1) @Max(1440) Integer plannedTime,
        @NotNull @Min(0) @Max(1440) Integer remainingTime,
        @NotNull Boolean done,
        @Min(0) @Max(2879) Integer plannedStart,
        @Min(0) @Max(2879) Integer plannedEnd) {
}
