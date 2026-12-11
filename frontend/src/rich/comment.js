// Simple comment extension for adding comments to text
import { Extension } from '@tiptap/core';

export const Comment = Extension.create({
  name: 'comment',

  addOptions() {
    return {
      // CSS class for comment styling
      HTMLAttributes: {
        class: 'comment'
      }
    };
  },

  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        comment: {
          default: null,
          parseHTML: (el) => el.dataset.comment || null,
          renderHTML: (attributes) => ({
            'data-comment': attributes.comment
          })
        }
      }
    }];
  },

  addCommands() {
    return {
      setComment: (value) => ({ commands }) => {
        return commands.updateAttributes('textStyle', { comment: value });
      },
      unsetComment: () => ({ commands }) => {
        return commands.updateAttributes('textStyle', { comment: null });
      }
    };
  },

  addProseMirrorPlugins() {
    return [
      // Add CSS styling for comments
      new Plugin({
        props: {
          attributes: {
            style: '-webkit-user-select: text; -moz-user-select: text; -ms-user-select: text; user-select: text;'
          }
        }
      })
    ];
  }
});