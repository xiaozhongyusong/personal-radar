package com.xiaozhongyusong.radar;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

final class ReminderPlan {
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private static final LocalTime FIRST_ALERT = LocalTime.of(9, 30);

    static LocalDate day(Instant time) {
        return time.atZone(BEIJING).toLocalDate();
    }

    static Instant next(Instant now, String readDay, Instant lastAlert) {
        LocalDate today = day(now);
        Instant first = today.atTime(FIRST_ALERT).atZone(BEIJING).toInstant();
        Instant tomorrow = today.plusDays(1).atTime(FIRST_ALERT).atZone(BEIJING).toInstant();
        if (today.toString().equals(readDay)) return tomorrow;
        if (now.isBefore(first)) return first;
        if (!day(lastAlert).equals(today)) return now;
        Instant retry = lastAlert.plus(5, ChronoUnit.MINUTES);
        if (!day(retry).equals(today)) return tomorrow;
        return now.isAfter(retry) ? now : retry;
    }
}
