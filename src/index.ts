#!/usr/bin/env node
/**
 * JPI MCP Server
 * Model Context Protocol server for Just Plan It API integration
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool
} from "@modelcontextprotocol/sdk/types.js";
import { JpiClient, JpiApiError } from './client.js';
import {
  CalendarApi,
  listCalendarExceptions,
  setCalendarExceptions,
  resetCalendarExceptions
} from './calendar.js';

// Environment configuration
const JPI_API_TOKEN = process.env.JPI_API_TOKEN;
const JPI_BASE_URL = process.env.JPI_BASE_URL || 'https://api.just-plan-it.com';

if (!JPI_API_TOKEN) {
  console.error('Error: JPI_API_TOKEN environment variable is required');
  process.exit(1);
}

// Initialize JPI client
const client = new JpiClient({
  baseUrl: JPI_BASE_URL,
  token: JPI_API_TOKEN
});

// ============================================
// Tool Definitions (72 tools)
// ============================================

const tools: Tool[] = [
  // ========== Helper Tool (1) ==========
  {
    name: 'jpi_api_info',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get information about the JPI API and available endpoints. Use this to understand what operations are available.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },

  // ========== Components (9 tools) ==========
  {
    name: 'jpi_list_components',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all components in the JPI system. Components are reusable building blocks that can be referenced by jobs.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_create_component',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create a new component with tasks.',
    inputSchema: {
      type: 'object',
      properties: {
        Name: { type: 'string', description: 'Component name' },
        Tasks: {
          type: 'array',
          description: 'Array of component tasks',
          items: {
            type: 'object',
            properties: {
              TaskNo: { type: 'string', description: 'Task number (e.g., "T010")' },
              Name: { type: 'string' },
              ProductionTimePerUnit: { type: 'number', description: 'Production time in seconds' },
              ResourceGroupConstraints: { type: 'array', description: 'Resource group constraints' }
            },
            required: ['TaskNo', 'ResourceGroupConstraints']
          }
        }
      },
      required: ['Name']
    }
  },
  {
    name: 'jpi_get_component',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific component by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Component GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_update_component',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update an existing component.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Component GUID' },
        Name: { type: 'string', description: 'New component name' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_delete_component',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a component by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Component GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_get_component_task',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific task within a component.',
    inputSchema: {
      type: 'object',
      properties: {
        componentGuid: { type: 'string', description: 'Component GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' }
      },
      required: ['componentGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_add_component_task',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add a new task to a component.',
    inputSchema: {
      type: 'object',
      properties: {
        componentGuid: { type: 'string', description: 'Component GUID' },
        TaskNo: { type: 'string', description: 'Task number (e.g., "T010")' },
        Name: { type: 'string', description: 'Task name' },
        ProductionTimePerUnit: { type: 'number', description: 'Production time in seconds' },
        SetupTime: { type: 'number', description: 'Setup time in seconds' },
        TeardownTime: { type: 'number', description: 'Teardown time in seconds' },
        ResourceGroupConstraints: { type: 'array', description: 'Resource group constraints array' }
      },
      required: ['componentGuid', 'TaskNo', 'ResourceGroupConstraints']
    }
  },
  {
    name: 'jpi_update_component_task',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a task within a component.',
    inputSchema: {
      type: 'object',
      properties: {
        componentGuid: { type: 'string', description: 'Component GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' },
        Name: { type: 'string', description: 'New task name' },
        ProductionTimePerUnit: { type: 'number', description: 'New production time in seconds' },
        SetupTime: { type: 'number', description: 'New setup time in seconds' },
        TeardownTime: { type: 'number', description: 'New teardown time in seconds' }
      },
      required: ['componentGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_delete_component_task',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a task from a component.',
    inputSchema: {
      type: 'object',
      properties: {
        componentGuid: { type: 'string', description: 'Component GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' }
      },
      required: ['componentGuid', 'taskGuid']
    }
  },

  // ========== Jobs (27 tools) ==========
  {
    name: 'jpi_list_jobs',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all jobs in the JPI system with FULL task details. WARNING: Returns large payload. Use jpi_list_jobs_summary for job overviews or jpi_list_jobs_at_risk for risk analysis.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_list_jobs_summary',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all jobs WITHOUT task details. Returns job metadata only (Name, DueDate, PlannedEnd, Status, etc.) with TaskCount. Use this for job overviews to reduce token usage (~80% smaller than jpi_list_jobs).',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_list_jobs_at_risk',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List jobs at risk of missing due dates. Returns only active jobs (Started/Planned, excludes Finished) where IsDueDateExceeded=true OR BufferLevel < threshold. Minimal fields for maximum token efficiency (~95% smaller than jpi_list_jobs).',
    inputSchema: {
      type: 'object',
      properties: {
        bufferThreshold: {
          type: 'number',
          description: 'BufferLevel threshold (default: 1.0). Jobs with BufferLevel below this are considered at risk. Negative BufferLevel means already late.'
        }
      },
      required: []
    }
  },
  {
    name: 'jpi_create_job',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create a new job with tasks and scheduling information.',
    inputSchema: {
      type: 'object',
      properties: {
        Name: { type: 'string', description: 'Job name' },
        JobNo: { type: 'string', description: 'Job number/external ID' },
        DueDate: { type: 'string', description: 'Due date (ISO 8601)' },
        ReleaseDate: { type: 'string', description: 'Release date (ISO 8601)' },
        Strategy: { type: 'string', description: 'Scheduling strategy (Asap, Jit, ASAP_PLUS, JIT_PLUS)', enum: ['Asap', 'Jit', 'ASAP_PLUS', 'JIT_PLUS'] },
        OrderStatus: { type: 'string', description: 'Job status (Quoted, Ordered, Released, Standby)', enum: ['Quoted', 'Ordered', 'Released', 'Standby'] },
        Customer: { type: 'string', description: 'Customer name' },
        Quantity: { type: 'number', description: 'Quantity to produce' },
        Tasks: { type: 'array', description: 'Array of job tasks' }
      },
      required: ['Name', 'Tasks']
    }
  },
  {
    name: 'jpi_get_job',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific job by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Job GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_update_job',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update an existing job.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Job GUID' },
        Name: { type: 'string', description: 'New job name' },
        DueDate: { type: 'string', description: 'New due date (ISO 8601)' },
        ReleaseDate: { type: 'string', description: 'New release date (ISO 8601)' },
        OrderStatus: { type: 'string', description: 'Job status', enum: ['Quoted', 'Ordered', 'Released', 'Standby'] },
        Strategy: { type: 'string', description: 'Scheduling strategy', enum: ['Asap', 'Jit', 'ASAP_PLUS', 'JIT_PLUS'] },
        Customer: { type: 'string', description: 'Customer name' },
        Quantity: { type: 'number', description: 'Quantity' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_delete_job',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a job by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Job GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_get_task',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific task within a job.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' }
      },
      required: ['jobGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_add_task',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add a new task to a job.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        TaskNo: { type: 'string', description: 'Task number (e.g., "T010")' },
        Name: { type: 'string', description: 'Task name' },
        ProductionTimePerUnit: { type: 'number', description: 'Production time in seconds' },
        SetupTime: { type: 'number', description: 'Setup time in seconds' },
        TeardownTime: { type: 'number', description: 'Teardown time in seconds' },
        TransferTime: { type: 'number', description: 'Transfer time in seconds' },
        ResourceGroupConstraints: { type: 'array', description: 'Resource group constraints array' },
        Quantity: { type: 'number', description: 'Quantity' },
        PredecessorTaskNos: { type: 'array', items: { type: 'string' }, description: 'Predecessor task numbers' }
      },
      required: ['jobGuid', 'TaskNo', 'ResourceGroupConstraints']
    }
  },
  {
    name: 'jpi_update_task',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a task within a job.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' },
        Name: { type: 'string', description: 'New task name' },
        ProductionTimePerUnit: { type: 'number', description: 'New production time in seconds' },
        SetupTime: { type: 'number', description: 'New setup time in seconds' },
        TeardownTime: { type: 'number', description: 'New teardown time in seconds' },
        TaskStatus: { type: 'string', description: 'Task status', enum: ['Planned', 'Started', 'Finished', 'None', 'Standby'] },
        StartNotEarlierThan: { type: 'string', description: 'Earliest start constraint (ISO 8601)' },
        EndNotLaterThan: { type: 'string', description: 'Latest end constraint (ISO 8601)' }
      },
      required: ['jobGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_delete_task',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a task from a job.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' }
      },
      required: ['jobGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_get_jcr',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a Job Component Reference (JCR) - a reference to a component used in a job.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        jcrGuid: { type: 'string', description: 'JCR GUID' }
      },
      required: ['jobGuid', 'jcrGuid']
    }
  },
  {
    name: 'jpi_add_jcr',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add a Job Component Reference to a job.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        ComponentGuid: { type: 'string', description: 'Component GUID to reference' },
        TaskNo: { type: 'string', description: 'Task number for the JCR' },
        Quantity: { type: 'number', description: 'Quantity' },
        PredecessorTaskNos: { type: 'array', items: { type: 'string' }, description: 'Predecessor task numbers' }
      },
      required: ['jobGuid', 'ComponentGuid']
    }
  },
  {
    name: 'jpi_update_jcr',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a Job Component Reference.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        jcrGuid: { type: 'string', description: 'JCR GUID' },
        TaskNo: { type: 'string', description: 'New task number' },
        Quantity: { type: 'number', description: 'New quantity' },
        PredecessorTaskNos: { type: 'array', items: { type: 'string' }, description: 'Predecessor task numbers' }
      },
      required: ['jobGuid', 'jcrGuid']
    }
  },
  {
    name: 'jpi_delete_jcr',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a Job Component Reference.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        jcrGuid: { type: 'string', description: 'JCR GUID' }
      },
      required: ['jobGuid', 'jcrGuid']
    }
  },
  {
    name: 'jpi_create_jobs_batch',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create multiple jobs in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobs: { type: 'array', description: 'Array of job objects to create' }
      },
      required: ['jobs']
    }
  },
  {
    name: 'jpi_update_jobs_batch',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update multiple jobs in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobs: { type: 'array', description: 'Array of job objects with guid and fields to update' }
      },
      required: ['jobs']
    }
  },
  {
    name: 'jpi_delete_jobs_batch',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete multiple jobs in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        guids: { type: 'array', items: { type: 'string' }, description: 'Array of job GUIDs to delete' }
      },
      required: ['guids']
    }
  },
  {
    name: 'jpi_add_tasks_batch',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add multiple tasks to a job in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        tasks: { type: 'array', description: 'Array of task objects to add' }
      },
      required: ['jobGuid', 'tasks']
    }
  },
  {
    name: 'jpi_update_tasks_batch',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update multiple tasks within a job in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        tasks: { type: 'array', description: 'Array of task objects with guid and fields to update' }
      },
      required: ['jobGuid', 'tasks']
    }
  },
  {
    name: 'jpi_delete_tasks_batch',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete multiple tasks from a job in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        taskGuids: { type: 'array', items: { type: 'string' }, description: 'Array of task GUIDs to delete' }
      },
      required: ['jobGuid', 'taskGuids']
    }
  },
  {
    name: 'jpi_add_jcrs_batch',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add multiple Job Component References to a job in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        jcrs: { type: 'array', description: 'Array of JCR objects to add' }
      },
      required: ['jobGuid', 'jcrs']
    }
  },
  {
    name: 'jpi_update_jcrs_batch',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update multiple Job Component References in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        jcrs: { type: 'array', description: 'Array of JCR objects with guid and fields to update' }
      },
      required: ['jobGuid', 'jcrs']
    }
  },
  {
    name: 'jpi_delete_jcrs_batch',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete multiple Job Component References in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        jobGuid: { type: 'string', description: 'Job GUID' },
        jcrGuids: { type: 'array', items: { type: 'string' }, description: 'Array of JCR GUIDs to delete' }
      },
      required: ['jobGuid', 'jcrGuids']
    }
  },
  {
    name: 'jpi_create_tasks_cross_jobs',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create tasks across multiple jobs in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        tasks: { type: 'array', description: 'Array of task objects with jobGuid specified for each' }
      },
      required: ['tasks']
    }
  },
  {
    name: 'jpi_update_tasks_cross_jobs',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update tasks across multiple jobs in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        tasks: { type: 'array', description: 'Array of task objects with guid and fields to update' }
      },
      required: ['tasks']
    }
  },
  {
    name: 'jpi_delete_tasks_cross_jobs',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete tasks across multiple jobs in a single batch operation.',
    inputSchema: {
      type: 'object',
      properties: {
        taskGuids: { type: 'array', items: { type: 'string' }, description: 'Array of task GUIDs to delete' }
      },
      required: ['taskGuids']
    }
  },

  // ========== Job Templates (13 tools) ==========
  {
    name: 'jpi_list_templates',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all job templates. Templates are reusable job definitions.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_create_template',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create a new job template.',
    inputSchema: {
      type: 'object',
      properties: {
        Name: { type: 'string', description: 'Template name' },
        HyperLinks: { type: 'array', description: 'Array of hyperlinks' }
      },
      required: ['Name']
    }
  },
  {
    name: 'jpi_get_template',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific job template by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Template GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_update_template',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update an existing job template.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Template GUID' },
        Name: { type: 'string', description: 'New template name' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_delete_template',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a job template by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Template GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_get_template_task',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific task within a template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' }
      },
      required: ['templateGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_add_template_task',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add a new task to a template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        TaskNo: { type: 'string', description: 'Task number (e.g., "T010")' },
        Name: { type: 'string', description: 'Task name' },
        ProductionTimePerUnit: { type: 'number', description: 'Production time in seconds' },
        SetupTime: { type: 'number', description: 'Setup time in seconds' },
        TeardownTime: { type: 'number', description: 'Teardown time in seconds' },
        ResourceGroupConstraints: { type: 'array', description: 'Resource group constraints' }
      },
      required: ['templateGuid', 'TaskNo', 'ResourceGroupConstraints']
    }
  },
  {
    name: 'jpi_update_template_task',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a task within a template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' },
        Name: { type: 'string', description: 'New task name' },
        ProductionTimePerUnit: { type: 'number', description: 'New production time in seconds' },
        SetupTime: { type: 'number', description: 'New setup time in seconds' },
        TeardownTime: { type: 'number', description: 'New teardown time in seconds' }
      },
      required: ['templateGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_delete_template_task',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a task from a template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        taskGuid: { type: 'string', description: 'Task GUID' }
      },
      required: ['templateGuid', 'taskGuid']
    }
  },
  {
    name: 'jpi_get_tcr',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a Template Component Reference (TCR).',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        tcrGuid: { type: 'string', description: 'TCR GUID' }
      },
      required: ['templateGuid', 'tcrGuid']
    }
  },
  {
    name: 'jpi_add_tcr',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add a Template Component Reference to a template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        ComponentGuid: { type: 'string', description: 'Component GUID to reference' },
        Quantity: { type: 'number', description: 'Quantity' }
      },
      required: ['templateGuid', 'ComponentGuid']
    }
  },
  {
    name: 'jpi_update_tcr',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a Template Component Reference.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        tcrGuid: { type: 'string', description: 'TCR GUID' },
        Quantity: { type: 'number', description: 'New quantity' }
      },
      required: ['templateGuid', 'tcrGuid']
    }
  },
  {
    name: 'jpi_delete_tcr',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a Template Component Reference.',
    inputSchema: {
      type: 'object',
      properties: {
        templateGuid: { type: 'string', description: 'Template GUID' },
        tcrGuid: { type: 'string', description: 'TCR GUID' }
      },
      required: ['templateGuid', 'tcrGuid']
    }
  },

  // ========== JPI Events (2 tools) ==========
  {
    name: 'jpi_get_events',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get JPI events (change log) created after a specific timestamp.',
    inputSchema: {
      type: 'object',
      properties: {
        createdAfter: { type: 'string', description: 'ISO 8601 timestamp - get events created after this time' }
      },
      required: ['createdAfter']
    }
  },
  {
    name: 'jpi_get_events_filtered',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get JPI events filtered by event type.',
    inputSchema: {
      type: 'object',
      properties: {
        createdAfter: { type: 'string', description: 'ISO 8601 timestamp' },
        eventType: {
          type: 'string',
          description: 'Event type filter (JobCreated, JobUpdated, JobDeleted, TaskCreated, TaskUpdated, TaskDeleted, ResourceCreated, ResourceUpdated, ResourceDeleted, etc.)',
          enum: ['JobCreated', 'JobUpdated', 'JobDeleted', 'TaskCreated', 'TaskUpdated', 'TaskDeleted', 'ComponentCreated', 'ComponentUpdated', 'ComponentDeleted', 'ResourceCreated', 'ResourceUpdated', 'ResourceDeleted', 'ResourceGroupCreated', 'ResourceGroupUpdated', 'ResourceGroupDeleted', 'ResourceCategoryCreated', 'ResourceCategoryUpdated', 'ResourceCategoryDeleted', 'JobTemplateCreated', 'JobTemplateUpdated', 'JobTemplateDeleted']
        }
      },
      required: ['createdAfter', 'eventType']
    }
  },

  // ========== Resource Categories (5 tools) ==========
  {
    name: 'jpi_list_resource_categories',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all resource categories. Categories group related resource groups.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_create_resource_category',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create a new resource category.',
    inputSchema: {
      type: 'object',
      properties: {
        Name: { type: 'string', description: 'Category name' }
      },
      required: ['Name']
    }
  },
  {
    name: 'jpi_get_resource_category',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific resource category by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Category GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_update_resource_category',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a resource category.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Category GUID' },
        Name: { type: 'string', description: 'New category name' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_delete_resource_category',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a resource category by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Category GUID' }
      },
      required: ['guid']
    }
  },

  // ========== Resource Groups (5 tools) ==========
  {
    name: 'jpi_list_resource_groups',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all resource groups. Groups organize resources that can perform similar work.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_create_resource_group',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create a new resource group. Without a category JPI makes one with the group\'s own name. To put a new resource in it, create the group first: a resource must name its groups when it is created.',
    inputSchema: {
      type: 'object',
      properties: {
        Name: { type: 'string', description: 'Group name' },
        ResourceCategoryGuid: { type: 'string', description: 'Category GUID (optional; sent to JPI as ResourceCategory)' },
        Resources: { type: 'array', items: { type: 'string' }, description: 'Array of resource GUIDs' }
      },
      required: ['Name']
    }
  },
  {
    name: 'jpi_get_resource_group',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific resource group by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Group GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_update_resource_group',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a resource group.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Group GUID' },
        Name: { type: 'string', description: 'New group name' },
        ResourceCategoryGuid: { type: 'string', description: 'New category GUID (sent to JPI as ResourceCategory)' },
        Resources: { type: 'array', items: { type: 'string' }, description: 'New resource GUIDs. Replaces the whole list.' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_delete_resource_group',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a resource group by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Group GUID' }
      },
      required: ['guid']
    }
  },

  // ========== Resources (5 tools) ==========
  {
    name: 'jpi_list_resources',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List all resources. Resources are machines, workers, or other entities that perform work.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_create_resource',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Create a new resource. JPI refuses one without its groups, so create the group first and pass it here.',
    inputSchema: {
      type: 'object',
      properties: {
        Name: { type: 'string', description: 'Resource name' },
        Capacity: { type: 'number', description: 'Resource capacity; 1 = one task at a time' },
        Finite: { type: 'boolean', description: 'Whether resource is finite' },
        ResourceGroups: { type: 'array', items: { type: 'string' }, description: 'GUIDs of the resource groups it belongs to' },
        ResourceGroupGuid: { type: 'string', description: 'One resource group GUID; the same as ResourceGroups with one entry' },
        WorktimesPerWeekday: { type: 'array', description: 'Seven of { DayOfWeek: "Monday".."Sunday", WorkTime: "08:10-12:00 13:00-17:30" }; "00:00-24:00" = all day, "" = closed' },
        CalendarExceptions: { type: 'array', description: 'Optional days that differ: { Date: "2027-01-01T00:00:00", WorkTime: "" }' }
      },
      required: ['Name', 'WorktimesPerWeekday']
    }
  },
  {
    name: 'jpi_get_resource',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get a specific resource by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Resource GUID' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_update_resource',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update a resource.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Resource GUID' },
        Name: { type: 'string', description: 'New resource name' },
        Capacity: { type: 'number', description: 'New capacity' },
        Finite: { type: 'boolean', description: 'Whether resource is finite' },
        Disabled: { type: 'boolean', description: 'Whether resource is disabled' },
        ResourceGroups: { type: 'array', items: { type: 'string' }, description: 'GUIDs of every group it belongs to. Replaces the whole list: read the resource first and send all of them.' },
        WorktimesPerWeekday: { type: 'array', description: 'Seven of { DayOfWeek, WorkTime }. Replaces the whole week.' },
        CalendarExceptions: { type: 'array', description: 'Days of { Date, WorkTime, Note, Category }. JPI merges them into the calendar by date: a day sent replaces the day on that date, days left out stay, and no day can be removed this way. A WorkTime of null is stored as "" (closed all day). Prefer jpi_set_calendar_exceptions / jpi_reset_calendar_exceptions, which check the work time and read the result back.' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_delete_resource',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    description: 'Delete a resource by its GUID.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Resource GUID' }
      },
      required: ['guid']
    }
  },

  // ========== Resource calendar exceptions (3 tools) ==========
  // JPI has no endpoint for one exception: the list goes through PATCH /v1/resources/{guid}, which merges it into the
  // calendar by date and cannot delete a day (measured against the live API for 1.1.0). Set and reset read the list,
  // change the days asked for, send all of it back and read it again, so a day is never changed at the cost of the
  // others, whatever the PATCH does with a list.
  {
    name: 'jpi_list_calendar_exceptions',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'List the calendar exceptions of one resource: the days whose work time differs from its weekday hours (holiday, leave, maintenance, overtime). Returns { Guid, Name, WorktimesPerWeekday, total, exceptions }: the weekday hours, the count of all exceptions, and the exceptions from `from` to `to` (both included) sorted by date. Leaves out the resource\'s LoadData, so use this and not jpi_get_resource to look at a calendar.',
    inputSchema: {
      type: 'object',
      properties: {
        guid: { type: 'string', description: 'Resource GUID' },
        from: { type: 'string', description: 'First day to show, "YYYY-MM-DD". Left out: from the earliest.' },
        to: { type: 'string', description: 'Last day to show, "YYYY-MM-DD". Left out: to the latest.' }
      },
      required: ['guid']
    }
  },
  {
    name: 'jpi_set_calendar_exceptions',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Add or change calendar exceptions on one or more resources, day by day, keeping every other exception of each resource. An exception gives the work time of that whole day and replaces the day\'s weekday hours; a day has one exception, so a day that already has one is replaced (note and category included). Use it to close a day (leave, holiday, machine down) or to open hours (overtime). DRY RUN FIRST: dry_run defaults to true and returns, per resource, what would be added and replaced (was / now) without writing; call again with dry_run: false to write. Every write is read back and checked (verified); the run stops at the first resource that cannot be read, written or verified, and written_guids names the ones already written. Overtime usually needs the day on both the machine and the people who run it, so pass all their GUIDs. JPI merges exceptions by date and its API cannot delete one: to give a day back its weekday hours use jpi_reset_calendar_exceptions.',
    inputSchema: {
      type: 'object',
      properties: {
        guids: { type: 'array', items: { type: 'string' }, description: 'Resource GUIDs, up to 20. Each gets the same days.' },
        days: {
          type: 'array',
          description: 'Up to 60 days, one entry per date.',
          items: {
            type: 'object',
            properties: {
              Date: { type: 'string', description: '"YYYY-MM-DD" (or "YYYY-MM-DDT00:00:00")' },
              WorkTime: { type: 'string', description: 'The work time of the whole day. "" = closed all day; otherwise segments "HH:MM-HH:MM" separated by one space, early to late, not overlapping, e.g. "08:10-10:00 10:10-12:00 13:00-15:00 15:10-17:30"; all day is "00:00-24:00".' },
              Note: { type: 'string', description: 'Free text kept with the day. Left out: none.' },
              Category: { type: 'string', description: 'Sent unchanged. Seen in JPI: "Vacation", "Maintenance", "Extra Time", "Sick leave", "Miscellaneous"; "" or left out: none.' }
            },
            required: ['Date', 'WorkTime']
          }
        },
        dry_run: { type: 'boolean', description: 'Default true: show what would change and write nothing. false: write, read back and verify.' }
      },
      required: ['guids', 'days']
    }
  },
  {
    name: 'jpi_reset_calendar_exceptions',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Give days that have a calendar exception their normal hours back, on one or more resources, keeping every other exception. JPI\'s API cannot delete an exception, so this does not remove it: it rewrites the exception of each date with the resource\'s own weekday hours for that date (from its WorktimesPerWeekday; a weekday that is closed stays closed), an empty category and a note saying it was reset. The day then plans like a normal day, and the entry stays listed in JPI until somebody deletes it there (Master data, Calendar exceptions). Use it to undo a leave, a machine-down day or an overtime day. A date that has no exception is reported in not_found and nothing is written for it. DRY RUN FIRST: dry_run defaults to true and returns, per resource, what would be reset (was / now) without writing; call again with dry_run: false to write. Every write is read back and checked (verified); the run stops at the first resource that cannot be read, written or verified, or that has no weekday hours for one of the dates.',
    inputSchema: {
      type: 'object',
      properties: {
        guids: { type: 'array', items: { type: 'string' }, description: 'Resource GUIDs, up to 20.' },
        dates: { type: 'array', items: { type: 'string' }, description: 'Up to 60 days to give their weekday hours back, "YYYY-MM-DD".' },
        dry_run: { type: 'boolean', description: 'Default true: show what would be reset and write nothing. false: write, read back and verify.' }
      },
      required: ['guids', 'dates']
    }
  },

  // ========== Settings (2 tools) ==========
  {
    name: 'jpi_get_settings',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: 'Get the JPI application settings including custom fields, planning configuration, and display options.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'jpi_update_settings',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: 'Update JPI application settings.',
    inputSchema: {
      type: 'object',
      properties: {
        PlanningStart: { type: 'string', description: 'Planning start date' },
        PlanningHorizon: { type: 'number', description: 'Planning horizon in days' },
        Locale: { type: 'string', description: 'Locale setting' }
      },
      required: []
    }
  }
];

// ============================================
// Tool Handler
// ============================================

/**
 * JPI's own names for two fields these tools named differently. Until 1.0.4 both were sent as given and JPI ignored them:
 * a resource could not be created at all ("Required property ResourceGroups is not set"), and a group's category was
 * never the one asked for.
 */
/**
 * A list that arrived as its JSON text is the list. A client that was started before a field was added to a tool does
 * not know the field is a list and sends it as text, which JPI refuses as "Error converting value".
 */
function listsOf(args: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const out = { ...args };
  for (const key of keys) {
    const value = out[key];
    if (typeof value !== 'string' || !value.trim().startsWith('[')) continue;
    try {
      const list: unknown = JSON.parse(value);
      if (Array.isArray(list)) out[key] = list;
    } catch {
      // not a list after all: JPI says what is wrong with it
    }
  }
  return out;
}

function resourceBody(args: Record<string, unknown>): Record<string, unknown> {
  const { guid: _guid, ResourceGroupGuid, ...given } = args;
  const rest = listsOf(given, ['ResourceGroups', 'WorktimesPerWeekday', 'CalendarExceptions']);
  if (rest.ResourceGroups === undefined && typeof ResourceGroupGuid === 'string' && ResourceGroupGuid !== '') {
    return { ...rest, ResourceGroups: [ResourceGroupGuid] };
  }
  return rest;
}

function groupBody(args: Record<string, unknown>): Record<string, unknown> {
  const { guid: _guid, ResourceCategoryGuid, ...given } = args;
  const rest = listsOf(given, ['Resources']);
  if (rest.ResourceCategory === undefined && typeof ResourceCategoryGuid === 'string' && ResourceCategoryGuid !== '') {
    return { ...rest, ResourceCategory: ResourceCategoryGuid };
  }
  return rest;
}

/** The two calls the calendar tools make. The PATCH carries the exceptions and nothing else of the resource. */
const calendarApi: CalendarApi = {
  read: (guid) => client.getResource(guid),
  write: (guid, exceptions) => client.updateResource(guid, { CalendarExceptions: exceptions } as any)
};

async function handleToolCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  try {
    switch (name) {
      // Helper
      case 'jpi_api_info':
        return {
          name: 'Just Plan It (JPI) API',
          version: 'v1',
          baseUrl: JPI_BASE_URL,
          categories: {
            components: '9 endpoints - Reusable building blocks',
            jobs: '27 endpoints - Work orders and production orders',
            templates: '13 endpoints - Reusable job definitions',
            events: '2 endpoints - Change tracking',
            resourceCategories: '5 endpoints - Category management',
            resourceGroups: '5 endpoints - Group management',
            resources: '5 endpoints - Machine/worker management',
            settings: '2 endpoints - Application configuration'
          },
          totalEndpoints: 69
        };

      // Components
      case 'jpi_list_components':
        return await client.listComponents();
      case 'jpi_create_component':
        return await client.createComponent(args as any);
      case 'jpi_get_component':
        return await client.getComponent(args.guid as string);
      case 'jpi_update_component':
        return await client.updateComponent(args.guid as string, args as any);
      case 'jpi_delete_component':
        return await client.deleteComponent(args.guid as string);
      case 'jpi_get_component_task':
        return await client.getComponentTask(args.componentGuid as string, args.taskGuid as string);
      case 'jpi_add_component_task':
        return await client.addComponentTask(args.componentGuid as string, args as any);
      case 'jpi_update_component_task':
        return await client.updateComponentTask(args.componentGuid as string, args.taskGuid as string, args as any);
      case 'jpi_delete_component_task':
        return await client.deleteComponentTask(args.componentGuid as string, args.taskGuid as string);

      // Jobs
      case 'jpi_list_jobs':
        return await client.listJobs();
      case 'jpi_list_jobs_summary': {
        const jobs = await client.listJobs();
        return jobs.map(job => {
          const { Tasks, ComponentReferences, ...summary } = job;
          return {
            ...summary,
            TaskCount: Tasks?.length || 0
          };
        });
      }
      case 'jpi_list_jobs_at_risk': {
        const jobs = await client.listJobs();
        const threshold = (args.bufferThreshold as number) ?? 1.0;
        return jobs
          .filter(job =>
            job.ExecuteStatus !== 'Finished' &&
            (job.IsDueDateExceeded || (job.BufferLevel !== undefined && job.BufferLevel < threshold))
          )
          .map(job => ({
            Guid: job.Guid,
            Name: job.Name,
            JobNo: job.JobNo,
            DueDate: job.DueDate,
            PlannedStart: job.PlannedStart,
            PlannedEnd: job.PlannedEnd,
            ReleaseDate: job.ReleaseDate,
            IsDueDateExceeded: job.IsDueDateExceeded,
            BufferLevel: job.BufferLevel,
            Buffer: job.Buffer,
            OrderStatus: job.OrderStatus,
            Strategy: job.Strategy,
            Customer: job.Customer,
            Quantity: job.Quantity,
            JobProgress: job.JobProgress,
            ExecuteStatus: job.ExecuteStatus,
            TaskCount: job.Tasks?.length || 0,
            FinishedTaskCount: job.Tasks?.filter(t => t.TaskStatus === 'Finished').length || 0,
            PlannedTaskCount: job.Tasks?.filter(t => t.TaskStatus === 'Planned').length || 0
          }));
      }
      case 'jpi_create_job':
        return await client.createJob(args as any);
      case 'jpi_get_job':
        return await client.getJob(args.guid as string);
      case 'jpi_update_job':
        return await client.updateJob(args.guid as string, args as any);
      case 'jpi_delete_job':
        return await client.deleteJob(args.guid as string);
      case 'jpi_get_task':
        return await client.getTask(args.jobGuid as string, args.taskGuid as string);
      case 'jpi_add_task':
        return await client.addTask(args.jobGuid as string, args as any);
      case 'jpi_update_task':
        return await client.updateTask(args.jobGuid as string, args.taskGuid as string, args as any);
      case 'jpi_delete_task':
        return await client.deleteTask(args.jobGuid as string, args.taskGuid as string);
      case 'jpi_get_jcr':
        return await client.getJcr(args.jobGuid as string, args.jcrGuid as string);
      case 'jpi_add_jcr':
        return await client.addJcr(args.jobGuid as string, args as any);
      case 'jpi_update_jcr':
        return await client.updateJcr(args.jobGuid as string, args.jcrGuid as string, args as any);
      case 'jpi_delete_jcr':
        return await client.deleteJcr(args.jobGuid as string, args.jcrGuid as string);
      case 'jpi_create_jobs_batch':
        return await client.createJobsBatch(args.jobs as any[]);
      case 'jpi_update_jobs_batch':
        return await client.updateJobsBatch(args.jobs as any[]);
      case 'jpi_delete_jobs_batch':
        return await client.deleteJobsBatch(args.guids as string[]);
      case 'jpi_add_tasks_batch':
        return await client.addTasksBatch(args.jobGuid as string, args.tasks as any[]);
      case 'jpi_update_tasks_batch':
        return await client.updateTasksBatch(args.jobGuid as string, args.tasks as any[]);
      case 'jpi_delete_tasks_batch':
        return await client.deleteTasksBatch(args.jobGuid as string, args.taskGuids as string[]);
      case 'jpi_add_jcrs_batch':
        return await client.addJcrsBatch(args.jobGuid as string, args.jcrs as any[]);
      case 'jpi_update_jcrs_batch':
        return await client.updateJcrsBatch(args.jobGuid as string, args.jcrs as any[]);
      case 'jpi_delete_jcrs_batch':
        return await client.deleteJcrsBatch(args.jobGuid as string, args.jcrGuids as string[]);
      case 'jpi_create_tasks_cross_jobs':
        return await client.createTasksCrossJobs(args.tasks as any[]);
      case 'jpi_update_tasks_cross_jobs':
        return await client.updateTasksCrossJobs(args.tasks as any[]);
      case 'jpi_delete_tasks_cross_jobs':
        return await client.deleteTasksCrossJobs(args.taskGuids as string[]);

      // Templates
      case 'jpi_list_templates':
        return await client.listTemplates();
      case 'jpi_create_template':
        return await client.createTemplate(args as any);
      case 'jpi_get_template':
        return await client.getTemplate(args.guid as string);
      case 'jpi_update_template':
        return await client.updateTemplate(args.guid as string, args as any);
      case 'jpi_delete_template':
        return await client.deleteTemplate(args.guid as string);
      case 'jpi_get_template_task':
        return await client.getTemplateTask(args.templateGuid as string, args.taskGuid as string);
      case 'jpi_add_template_task':
        return await client.addTemplateTask(args.templateGuid as string, args as any);
      case 'jpi_update_template_task':
        return await client.updateTemplateTask(args.templateGuid as string, args.taskGuid as string, args as any);
      case 'jpi_delete_template_task':
        return await client.deleteTemplateTask(args.templateGuid as string, args.taskGuid as string);
      case 'jpi_get_tcr':
        return await client.getTcr(args.templateGuid as string, args.tcrGuid as string);
      case 'jpi_add_tcr':
        return await client.addTcr(args.templateGuid as string, args as any);
      case 'jpi_update_tcr':
        return await client.updateTcr(args.templateGuid as string, args.tcrGuid as string, args as any);
      case 'jpi_delete_tcr':
        return await client.deleteTcr(args.templateGuid as string, args.tcrGuid as string);

      // Events
      case 'jpi_get_events':
        return await client.getEvents(args.createdAfter as string);
      case 'jpi_get_events_filtered':
        return await client.getEventsFiltered(args.createdAfter as string, args.eventType as any);

      // Resource Categories
      case 'jpi_list_resource_categories':
        return await client.listResourceCategories();
      case 'jpi_create_resource_category':
        return await client.createResourceCategory(args as any);
      case 'jpi_get_resource_category':
        return await client.getResourceCategory(args.guid as string);
      case 'jpi_update_resource_category':
        return await client.updateResourceCategory(args.guid as string, args as any);
      case 'jpi_delete_resource_category':
        return await client.deleteResourceCategory(args.guid as string);

      // Resource Groups
      case 'jpi_list_resource_groups':
        return await client.listResourceGroups();
      case 'jpi_create_resource_group':
        return await client.createResourceGroup(groupBody(args) as any);
      case 'jpi_get_resource_group':
        return await client.getResourceGroup(args.guid as string);
      case 'jpi_update_resource_group':
        return await client.updateResourceGroup(args.guid as string, groupBody(args) as any);
      case 'jpi_delete_resource_group':
        return await client.deleteResourceGroup(args.guid as string);

      // Resources
      case 'jpi_list_resources':
        return await client.listResources();
      case 'jpi_create_resource':
        // JPI answers 500 with an empty body when a new resource has no CalendarExceptions at all, though its schema
        // calls the field nullable. An empty list is "no exceptions".
        return await client.createResource({ CalendarExceptions: [], ...resourceBody(args) } as any);
      case 'jpi_get_resource':
        return await client.getResource(args.guid as string);
      case 'jpi_update_resource':
        return await client.updateResource(args.guid as string, resourceBody(args) as any);
      case 'jpi_delete_resource':
        return await client.deleteResource(args.guid as string);

      // Resource calendar exceptions
      case 'jpi_list_calendar_exceptions':
        return await listCalendarExceptions(calendarApi, args ?? {});
      case 'jpi_set_calendar_exceptions':
        return await setCalendarExceptions(calendarApi, listsOf(args ?? {}, ['guids', 'days']));
      case 'jpi_reset_calendar_exceptions':
        return await resetCalendarExceptions(calendarApi, listsOf(args ?? {}, ['guids', 'dates']));

      // Settings
      case 'jpi_get_settings':
        return await client.getSettings();
      case 'jpi_update_settings':
        return await client.updateSettings(args as any);

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    if (error instanceof JpiApiError) {
      return {
        error: true,
        status: error.status,
        statusText: error.statusText,
        message: error.message,
        body: error.body
      };
    }
    throw error;
  }
}

// ============================================
// MCP Server Setup
// ============================================

const server = new Server(
  {
    name: 'jpi-mcp',
    version: '1.0.0'
  },
  {
    capabilities: {
      tools: {}
    }
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    const result = await handleToolCall(name, args as Record<string, unknown>);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2)
        }
      ]
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ error: errorMessage }, null, 2)
        }
      ],
      isError: true
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('JPI MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});
