package com.collab.live;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class LiveConfig {

  /** shutdown: app band hote waqt bacha hua sab DB mein save karta hai. */
  @Bean(destroyMethod = "shutdown")
  public LiveDocuments liveDocuments(
      LiveDocuments.Persistence persistence,
      LiveDocuments.Publisher publisher,
      @Value("${collab.persistence.save-debounce:2s}") Duration debounce,
      @Value("${collab.persistence.save-max-wait:10s}") Duration maxWait,
      @Value("${collab.persistence.auto-snapshot-interval:5m}") Duration autoSnapshotInterval,
      @Value("${collab.persistence.max-ot-history:1000}") int maxOtHistory) {
    return new LiveDocuments(
        persistence,
        publisher,
        new LiveDocuments.Settings(debounce, maxWait, autoSnapshotInterval, maxOtHistory));
  }
}
