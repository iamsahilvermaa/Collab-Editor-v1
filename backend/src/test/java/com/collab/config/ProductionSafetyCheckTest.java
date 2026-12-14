package com.collab.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.collab.auth.JwtService;
import org.junit.jupiter.api.Test;

class ProductionSafetyCheckTest {

  private static final String GOOD_SECRET = "z9Qm4vLx2Rt8Yp6Kc1Wd5Hn3Bs7Jf0Ua";
  private static final String[] GOOD_ORIGINS = {"https://collab.example.com"};

  @Test
  void goodSettingsStartFine() {
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, GOOD_ORIGINS)).isEmpty();
    new ProductionSafetyCheck(GOOD_SECRET, GOOD_ORIGINS); // no exception should occur
  }

  @Test
  void devDefaultSecretBlocksStartup() {
    assertThatThrownBy(() -> new ProductionSafetyCheck(JwtService.DEV_DEFAULT_SECRET, GOOD_ORIGINS))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("app.jwt.secret");
  }

  @Test
  void missingOrBlankSecretBlocksStartup() {
    assertThat(ProductionSafetyCheck.problems("", GOOD_ORIGINS)).hasSize(1);
    assertThat(ProductionSafetyCheck.problems("   ", GOOD_ORIGINS)).hasSize(1);
    assertThat(ProductionSafetyCheck.problems(null, GOOD_ORIGINS)).hasSize(1);
  }

  @Test
  void placeholderSecretBlocksStartupEvenIfLongEnough() {
    assertThat(
            ProductionSafetyCheck.problems(
                "please-change-me-to-something-real-1234567890", GOOD_ORIGINS))
        .hasSize(1);
  }

  @Test
  void shortSecretBlocksStartup() {
    assertThat(ProductionSafetyCheck.problems("short-but-unique", GOOD_ORIGINS)).isNotEmpty();
  }

  @Test
  void wildcardOrEmptyOriginsBlockStartup() {
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, new String[] {"*"})).hasSize(1);
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, new String[] {" * "})).hasSize(1);
    assertThat(
            ProductionSafetyCheck.problems(
                GOOD_SECRET, new String[] {"https://collab.example.com", "*"}))
        .hasSize(1);
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, new String[] {})).hasSize(1);
  }

  @Test
  void allProblemsAreReportedTogether() {
    assertThatThrownBy(
            () -> new ProductionSafetyCheck(JwtService.DEV_DEFAULT_SECRET, new String[] {"*"}))
        .hasMessageContaining("app.jwt.secret")
        .hasMessageContaining("app.ws.allowed-origins");
  }

  @Test
  void productionRequiresMailCredentials() {
    assertThatThrownBy(
            () -> new ProductionSafetyCheck(GOOD_SECRET, GOOD_ORIGINS, "smtp.gmail.com", "", ""))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("SMTP credentials");
  }

  @Test
  void productionWithMailCredentialsStartsFine() {
    new ProductionSafetyCheck(
        GOOD_SECRET, GOOD_ORIGINS, "smtp.gmail.com", "test@example.com", "test-password");
  }

  @Test
  void verificationOnWithoutSmtpIsRejected() {
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, GOOD_ORIGINS, true, "")).hasSize(1);
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, GOOD_ORIGINS, true, "  ")).hasSize(1);
  }

  @Test
  void verificationOnWithSmtpOrOffIsFine() {
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, GOOD_ORIGINS, true, "smtp.gmail.com"))
        .isEmpty();
    assertThat(ProductionSafetyCheck.problems(GOOD_SECRET, GOOD_ORIGINS, false, "")).isEmpty();
  }

  @Test
  void apiModeDoesNotRequireSmtpCredentials() {
    new ProductionSafetyCheck(
        GOOD_SECRET, GOOD_ORIGINS, "", "", "", "api", "test-key", "sender@example.com");
  }

  @Test
  void apiModeRejectsMissingCredentialsEvenWhenSmtpIsConfigured() {
    assertThatThrownBy(
            () ->
                new ProductionSafetyCheck(
                    GOOD_SECRET,
                    GOOD_ORIGINS,
                    "smtp.gmail.com",
                    "test@example.com",
                    "password",
                    "api",
                    "",
                    ""))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("BREVO_API_KEY");
  }

  @Test
  void unknownProviderIsRejected() {
    assertThatThrownBy(
            () -> new ProductionSafetyCheck(GOOD_SECRET, GOOD_ORIGINS, "", "", "", "auto", "", ""))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("COLLAB_MAIL_PROVIDER");
  }
}
