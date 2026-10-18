package com.collab.document;

/**
 * How a version was created: automatically (AUTO), requested by the user (MANUAL), or just before a
 * restore (PRE_RESTORE).
 */
public enum VersionKind {
  AUTO,
  MANUAL,
  PRE_RESTORE
}
