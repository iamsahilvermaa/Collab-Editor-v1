package com.collab.document;

/** Ek user ka ek document par haq. */
public enum Access {
  VIEWER,
  EDITOR,
  OWNER,
  COMMENTER;

  public boolean canEdit() {
    return this == EDITOR || this == OWNER;
  }

  public boolean canManage() {
    return this == OWNER;
  }
}
