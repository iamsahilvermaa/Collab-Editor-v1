package com.collab.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Step 2: password mein letter, number aur symbol teeno hone chahiye. */
@Documented
@Constraint(validatedBy = StrongPasswordValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
public @interface StrongPassword {

  String message() default
      "Password mein kam se kam 8 characters, ek letter, ek number aur ek symbol (jaise @ # $ !)"
          + " hona chahiye";

  Class<?>[] groups() default {};

  Class<? extends Payload>[] payload() default {};
}
