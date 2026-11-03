import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useTasks } from '../contexts/TasksContext';
import { projectsAPI, tasksAPI } from '../services/api';
import {
  processTaskImageFiles,
  buildTaskDescription,
  validateDescriptionForFirestore,
  ensureImageDataUrlsFitTaskStorage,
  getTaskSaveErrorMessage,
} from '../utils/taskImages';
import TaskFormModal from './TaskFormModal';

// The Tasks board remembers its selected project here; new tasks default to it.
const SELECTED_PROJECT_KEY = 'selectedProjectId';

function rememberedProjectId() {
  try {
    return localStorage.getItem(SELECTED_PROJECT_KEY);
  } catch {
    return null;
  }
}

/**
 * App-wide "New task" dialog. Opens over whatever page is showing and lets the
 * user pick the project the task goes into. The live task feed picks the new
 * task up on every page.
 */
export default function CreateTaskModal({ open, onClose }) {
  const { setTasks } = useTasks();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [images, setImages] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fresh project list on each open, so projects created meanwhile show up.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setProjectsLoading(true);
    projectsAPI
      .listProjects()
      .then((res) => {
        if (cancelled) return;
        const list = res.data.projects || [];
        setProjects(list);
        setProjectId((current) => {
          if (list.some((p) => p.id === current)) return current;
          const remembered = rememberedProjectId();
          return list.some((p) => p.id === remembered) ? remembered : list[0]?.id || '';
        });
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load projects');
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const reset = () => {
    setTitle('');
    setDescription('');
    setPriority('medium');
    setDueDate('');
    setImages([]);
  };

  const close = () => {
    if (isSubmitting) return;
    reset();
    onClose();
  };

  const attachFiles = async (files) => {
    const { items, errors } = await processTaskImageFiles(files, images.length);
    errors.forEach((msg) => toast.error(msg));
    if (items.length) {
      setImages((prev) => [...prev, ...items]);
    } else if (files?.length) {
      toast.error('Could not add file — use PNG, JPG, GIF, or WebP under 5MB');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (isSubmitting || !title.trim()) return;
    if (!projectId) {
      toast.error('Choose a project for the task');
      return;
    }

    setIsSubmitting(true);
    try {
      const optimizedUrls = await ensureImageDataUrlsFitTaskStorage(images.map((img) => img.dataUrl));
      const fullDescription = buildTaskDescription(description, optimizedUrls);
      const sizeError = validateDescriptionForFirestore(fullDescription);
      if (sizeError) {
        toast.error(sizeError);
        return;
      }
      const response = await tasksAPI.createTask({
        title: title.trim(),
        description: fullDescription,
        priority,
        dueDate: dueDate || null,
        projectId,
      });
      setTasks((prev) => (prev.some((t) => t._id === response.data._id) ? prev : [...prev, response.data]));
      const projectName = projects.find((p) => p.id === projectId)?.name;
      toast.success(projectName ? `Task added to ${projectName}` : 'Task added');
      reset();
      onClose();
    } catch (error) {
      console.error('Error adding task:', error);
      toast.error(
        getTaskSaveErrorMessage(error, buildTaskDescription(description, images.map((img) => img.dataUrl)))
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <TaskFormModal
      mode="create"
      open={open}
      onClose={close}
      onSubmit={submit}
      title={title}
      onTitleChange={setTitle}
      description={description}
      onDescriptionChange={setDescription}
      priority={priority}
      onPriorityChange={setPriority}
      dueDate={dueDate}
      onDueDateChange={setDueDate}
      projects={projects}
      projectId={projectId}
      onProjectChange={setProjectId}
      projectsLoading={projectsLoading}
      isSubmitting={isSubmitting}
      attachments={images}
      onAttachmentsChange={setImages}
      onAttachFiles={attachFiles}
      titleError={!title.trim() ? 'Task name is required' : undefined}
    />
  );
}
