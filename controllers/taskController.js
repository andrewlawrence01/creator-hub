import taskModel from '../models/taskModel.js';
import workspaceModel from '../models/workspaceModel.js';

const MANAGER_ROLES = ['owner', 'admin', 'editor'];

const TASK_STATUSES = [
    'todo',
    'in_progress',
    'review',
    'completed',
    'blocked'
];

const TASK_PRIORITIES = [
    'low',
    'medium',
    'high',
    'urgent'
];

function canManageTasks(workspace) {
    return workspace && MANAGER_ROLES.includes(workspace.workspace_role);
}

function parsePositiveInteger(value) {
    const parsed = Number(value);

    return Number.isInteger(parsed) && parsed > 0
        ? parsed
        : null;
}

function parseOptionalInteger(value) {
    if (value === undefined || value === null || value === '') {
        return null;
    }

    return parsePositiveInteger(value);
}

function getTaskFormData(body) {
    const taskTitle = String(body.task_title || '').trim();
    const description = String(body.description || '').trim();

    const projectId = parseOptionalInteger(body.project_id);
    const contentId = parseOptionalInteger(body.content_id);
    const assignedTo = parseOptionalInteger(body.assigned_to);

    const taskStatus = String(body.task_status || 'todo');
    const priority = String(body.priority || 'medium');
    const dueDate = String(body.due_date || '').trim();

    const errors = [];

    if (!taskTitle || taskTitle.length > 200) {
        errors.push('Task title is required and must be 200 characters or fewer.');
    }

    if (!projectId && !contentId) {
        errors.push('A task must be linked to a project, content item, or both.');
    }

    if (
        body.project_id &&
        !projectId
    ) {
        errors.push('Please select a valid project.');
    }

    if (
        body.content_id &&
        !contentId
    ) {
        errors.push('Please select a valid content item.');
    }

    if (
        body.assigned_to &&
        !assignedTo
    ) {
        errors.push('Please select a valid workspace member.');
    }

    if (!TASK_STATUSES.includes(taskStatus)) {
        errors.push('Please select a valid task status.');
    }

    if (!TASK_PRIORITIES.includes(priority)) {
        errors.push('Please select a valid task priority.');
    }

    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
        errors.push('Please enter a valid due date.');
    }

    return {
        data: {
            taskTitle,
            description,
            projectId,
            contentId,
            assignedTo,
            taskStatus,
            priority,
            dueDate: dueDate || null
        },
        errors
    };
}

async function loadTaskFormOptions(workspaceId, userId) {
    return taskModel.getTaskFormOptions(workspaceId, userId);
}

// Display all tasks in a workspace.
async function showTasks(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const userId = req.session.user.user_id;

        if (!workspaceId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        const tasks = await taskModel.getTasksByWorkspace(
            workspaceId,
            userId
        );

        res.render('tasks/index', {
            user: req.session.user,
            workspace,
            tasks,
            canManage: canManageTasks(workspace)
        });
    } catch (error) {
        console.error('Error displaying tasks:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load workspace tasks.'
        });
    }
}

// Display the task creation form.
async function showCreateTask(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const userId = req.session.user.user_id;

        if (!workspaceId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        if (!canManageTasks(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to create tasks.'
            });
        }

        const options = await loadTaskFormOptions(workspaceId, userId);

        if (!options) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace options could not be loaded.'
            });
        }

        res.render('tasks/create', {
            user: req.session.user,
            workspace,
            projects: options.projects,
            contentItems: options.contentItems,
            members: options.members,
            errors: [],
            formData: {}
        });
    } catch (error) {
        console.error('Error displaying task creation form:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load the task creation form.'
        });
    }
}

// Create a task.
async function createTask(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const userId = req.session.user.user_id;

        if (!workspaceId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        if (!canManageTasks(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to create tasks.'
            });
        }

        const { data, errors } = getTaskFormData(req.body);

        const options = await loadTaskFormOptions(workspaceId, userId);

        if (!options) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace options could not be loaded.'
            });
        }

        if (errors.length > 0) {
            return res.status(400).render('tasks/create', {
                user: req.session.user,
                workspace,
                projects: options.projects,
                contentItems: options.contentItems,
                members: options.members,
                errors,
                formData: req.body
            });
        }

        const task = await taskModel.createTask({
            workspaceId,
            userId,
            ...data
        });

        if (!task) {
            return res.status(400).render('tasks/create', {
                user: req.session.user,
                workspace,
                projects: options.projects,
                contentItems: options.contentItems,
                members: options.members,
                errors: [
                    'The task could not be created. Verify your project, content item, and assignee selections.'
                ],
                formData: req.body
            });
        }

        res.redirect(`/workspaces/${workspaceId}/tasks`);
    } catch (error) {
        console.error('Error creating task:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to create the task.'
        });
    }
}

// Display one task.
async function showTaskDetails(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const taskId = parsePositiveInteger(req.params.taskId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !taskId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace or task.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        const task = await taskModel.getTaskById(
            taskId,
            workspaceId,
            userId
        );

        if (!task) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Task not found.'
            });
        }

        res.render('tasks/details', {
            user: req.session.user,
            workspace,
            task,
            canManage: canManageTasks(workspace)
        });
    } catch (error) {
        console.error('Error displaying task details:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load task details.'
        });
    }
}

// Display the task edit form.
async function showEditTask(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const taskId = parsePositiveInteger(req.params.taskId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !taskId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace or task.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        if (!canManageTasks(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to edit tasks.'
            });
        }

        const task = await taskModel.getTaskById(
            taskId,
            workspaceId,
            userId
        );

        if (!task) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Task not found.'
            });
        }

        const options = await loadTaskFormOptions(workspaceId, userId);

        if (!options) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace options could not be loaded.'
            });
        }

        res.render('tasks/edit', {
            user: req.session.user,
            workspace,
            task,
            projects: options.projects,
            contentItems: options.contentItems,
            members: options.members,
            errors: [],
            formData: task
        });
    } catch (error) {
        console.error('Error displaying task edit form:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load the task edit form.'
        });
    }
}

// Update a task.
async function editTask(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const taskId = parsePositiveInteger(req.params.taskId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !taskId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace or task.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        if (!canManageTasks(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to edit tasks.'
            });
        }

        const task = await taskModel.getTaskById(
            taskId,
            workspaceId,
            userId
        );

        if (!task) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Task not found.'
            });
        }

        const { data, errors } = getTaskFormData(req.body);

        const options = await loadTaskFormOptions(workspaceId, userId);

        if (!options) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace options could not be loaded.'
            });
        }

        if (errors.length > 0) {
            return res.status(400).render('tasks/edit', {
                user: req.session.user,
                workspace,
                task,
                projects: options.projects,
                contentItems: options.contentItems,
                members: options.members,
                errors,
                formData: req.body
            });
        }

        const updatedTask = await taskModel.updateTask({
            taskId,
            workspaceId,
            userId,
            ...data
        });

        if (!updatedTask) {
            return res.status(400).render('tasks/edit', {
                user: req.session.user,
                workspace,
                task,
                projects: options.projects,
                contentItems: options.contentItems,
                members: options.members,
                errors: [
                    'The task could not be updated. Verify your project, content item, and assignee selections.'
                ],
                formData: req.body
            });
        }

        res.redirect(`/workspaces/${workspaceId}/tasks/${taskId}`);
    } catch (error) {
        console.error('Error updating task:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to update the task.'
        });
    }
}

// Delete a task.
async function deleteTask(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const taskId = parsePositiveInteger(req.params.taskId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !taskId) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'Invalid workspace or task.'
            });
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Workspace not found.'
            });
        }

        if (!canManageTasks(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to delete tasks.'
            });
        }

        const task = await taskModel.getTaskById(
            taskId,
            workspaceId,
            userId
        );

        if (!task) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Task not found.'
            });
        }

        const deleted = await taskModel.deleteTask(
            taskId,
            workspaceId,
            userId
        );

        if (!deleted) {
            return res.status(409).render('error', {
                user: req.session.user,
                statusCode: 409,
                message: 'The task could not be deleted.'
            });
        }

        res.redirect(`/workspaces/${workspaceId}/tasks`);
    } catch (error) {
        if (error.code === '23503') {
            return res.status(409).render('error', {
                user: req.session.user,
                statusCode: 409,
                message: 'This task has comments. Remove or reassign those comments before deleting the task.'
            });
        }

        console.error('Error deleting task:', error);

        res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to delete the task.'
        });
    }
}

export default {
    showTasks,
    showCreateTask,
    createTask,
    showTaskDetails,
    showEditTask,
    editTask,
    deleteTask
};