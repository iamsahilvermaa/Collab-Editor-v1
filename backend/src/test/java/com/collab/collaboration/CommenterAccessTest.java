package com.collab.collaboration;

import static org.junit.jupiter.api.Assertions.*;

import com.collab.document.Access;
import org.junit.jupiter.api.Test;

class CommenterAccessTest {
  @Test
  void commenterCannotEditOrManageDocument() {
    assertFalse(Access.COMMENTER.canEdit());
    assertFalse(Access.COMMENTER.canManage());
  }

  @Test
  void clusterRoleOrdinalsStayCompatible() {
    assertEquals(0, Access.VIEWER.ordinal());
    assertEquals(1, Access.EDITOR.ordinal());
    assertEquals(2, Access.OWNER.ordinal());
  }
}
